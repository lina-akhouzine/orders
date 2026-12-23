
import sqlite3
import psycopg2

# Connexion a la sauvegarde SQLite
sqlite_conn = sqlite3.connect(
    "file:backups/orders_backup.db?mode=ro",
    uri=True
)

# Connexion a CockroachDB
cockroach_conn = psycopg2.connect(
    host="localhost",
    port=26257,
    database="orders_db",
    user="root",
    sslmode="disable"
)

try:
    src = sqlite_conn.cursor()
    dst = cockroach_conn.cursor()

    # Verification de la base source
    if src.execute("PRAGMA foreign_key_check").fetchall():
        raise ValueError("Relations SQLite invalides")

    orders = src.execute("""
        SELECT id, user_id, customer_name,
               customer_address, customer_city,
               total, status, created_at
        FROM orders
    """).fetchall()

    items = src.execute("""
        SELECT id, order_id, product_id,
               name, price, quantity
        FROM order_items
    """).fetchall()

    print("Commandes SQLite :", len(orders))
    print("Articles SQLite :", len(items))

    # Eviter une migration en double
    dst.execute("SELECT COUNT(*) FROM orders")
    if dst.fetchone()[0] != 0:
        raise ValueError("La table orders n'est pas vide")

    dst.execute("SELECT COUNT(*) FROM order_items")
    if dst.fetchone()[0] != 0:
        raise ValueError("La table order_items n'est pas vide")

    # Migration des commandes
    dst.executemany("""
        INSERT INTO orders (
            id, user_id, customer_name,
            customer_address, customer_city,
            total, status, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
    """, orders)

    # Migration des articles
    dst.executemany("""
        INSERT INTO order_items (
            id, order_id, product_id,
            name, price, quantity
        )
        VALUES (%s, %s, %s, %s, %s, %s)
    """, items)

    # Ajustement de la sequence des identifiants
    max_id = max((item[0] for item in items), default=0)

    src.execute("""
        SELECT seq FROM sqlite_sequence
        WHERE name = 'order_items'
    """)

    sequence = src.fetchone()
    if sequence:
        max_id = max(max_id, sequence[0])

    dst.execute(
        "SELECT setval('order_items_id_seq', %s, false)",
        (max_id + 1,)
    )

    # Verification des donnees transferees
    dst.execute("SELECT * FROM orders ORDER BY id")
    assert dst.fetchall() == sorted(orders, key=lambda r: r[0])

    dst.execute("SELECT * FROM order_items ORDER BY id")
    assert dst.fetchall() == sorted(items, key=lambda r: r[0])

    cockroach_conn.commit()

    print("------------------------------")
    print("Migration reussie !")
    print("Commandes migrees :", len(orders))
    print("Articles migres :", len(items))
    print("Prochain identifiant :", max_id + 1)
    print("Integrite des donnees verifiee")
    print("------------------------------")

except Exception as e:
    cockroach_conn.rollback()
    print("Erreur :", e)
    print("Transaction de migration annulee")
    raise

finally:
    sqlite_conn.close()
    cockroach_conn.close()
