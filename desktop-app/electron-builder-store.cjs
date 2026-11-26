const required = ['STORE_IDENTITY_NAME', 'STORE_PUBLISHER', 'STORE_PUBLISHER_DISPLAY_NAME'];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  throw new Error(`Set GitHub Actions variables before building the Store package: ${missing.join(', ')}`);
}

module.exports = {
  forceCodeSigning: false,
  appx: {
    applicationId: 'EcoGuardian',
    identityName: process.env.STORE_IDENTITY_NAME,
    publisher: process.env.STORE_PUBLISHER,
    publisherDisplayName: process.env.STORE_PUBLISHER_DISPLAY_NAME,
    displayName: 'EcoGuardian',
    artifactName: 'EcoGuardian-Store-${version}-${arch}.${ext}',
    minVersion: '10.0.17763.0',
    languages: ['en-US'],
    capabilities: ['runFullTrust', 'internetClient', 'location', 'microphone', 'webcam'],
  },
};
