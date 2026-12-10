const required = ['STORE_IDENTITY_NAME', 'STORE_PUBLISHER', 'STORE_PUBLISHER_DISPLAY_NAME'];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  throw new Error(`Set GitHub Actions variables before building the Store package: ${missing.join(', ')}`);
}

const identityName = process.env.STORE_IDENTITY_NAME.trim();
if (!/^[a-zA-Z0-9.-]{3,50}$/.test(identityName)) {
  throw new Error(`Invalid STORE_IDENTITY_NAME ${JSON.stringify(identityName)}. Copy the exact Package/Identity/Name from Partner Center; only letters, numbers, periods, and dashes are allowed.`);
}

module.exports = {
  forceCodeSigning: false,
  appx: {
    applicationId: 'EcoGuardian',
    identityName,
    publisher: process.env.STORE_PUBLISHER.trim(),
    publisherDisplayName: process.env.STORE_PUBLISHER_DISPLAY_NAME.trim(),
    displayName: 'EcoGuardian',
    backgroundColor: '#F6F6F1',
    artifactName: 'EcoGuardian-Store-${version}-${arch}.${ext}',
    minVersion: '10.0.17763.0',
    languages: ['en-US'],
    capabilities: ['runFullTrust', 'internetClient', 'location', 'microphone', 'webcam'],
  },
};
