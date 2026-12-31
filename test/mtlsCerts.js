const { pki, md, util, random } = require("node-forge");

function issue(cn, issuer) {
  const keys = pki.rsa.generateKeyPair(2048);
  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01" + util.bytesToHex(random.getBytesSync(12));
  cert.validity.notBefore = new Date(Date.now() - 60000);
  cert.validity.notAfter = new Date(+cert.validity.notBefore + 365 * 86400000);
  cert.setSubject([{name:"commonName", value:cn}]);
  cert.setIssuer((issuer?.cert || cert).subject.attributes);
  cert.setExtensions([
    {name:"basicConstraints", critical:true, cA:!issuer},
    {name:"keyUsage", critical:true, digitalSignature:true, keyEncipherment:!!issuer, keyCertSign:!issuer},
    ...(issuer ? [
      {name:"extKeyUsage", serverAuth:true, clientAuth:true},
      {name:"subjectAltName", altNames:[{type:2, value:cn}]},
    ] : []),
  ]);
  cert.sign(issuer?.key || keys.privateKey, md.sha256.create());
  return {cert, key:keys.privateKey};
}

function testPki() {
  const root = issue("msoa-team-ca");
  const leaf = (name, ca = root) => {
    const {cert, key} = issue(name + "-service", ca);
    return {cert:pki.certificateToPem(cert), key:pki.privateKeyToPem(key)};
  };
  return {
    ca:pki.certificateToPem(root.cert), orders:leaf("orders"), payments:leaf("payments"),
    shipping:leaf("shipping"), catalog:leaf("catalog"), rogue:leaf("payments", issue("rogue-ca")),
  };
}
module.exports = { testPki };
