module.exports = {
  appId: 'org.kindred.animalrescue.desktop',
  productName: 'EcoGuardian',
  forceCodeSigning: false,
  electronVersion: '44.7.0',
  npmRebuild: false,
  directories: { output: '../desktop-release' },
  files: ['dist/**/*', 'electron/main.cjs'],
  protocols: [{ name: 'EcoGuardian account confirmation', schemes: ['kindred'] }],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: 'EcoGuardian-Setup-${version}-${arch}.${ext}',
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'EcoGuardian',
  },
  mac: {
    category: 'public.app-category.lifestyle',
    extendInfo: {
      NSCameraUsageDescription: 'EcoGuardian uses your camera for video calls you choose to join.',
      NSMicrophoneUsageDescription: 'EcoGuardian uses your microphone for voice and video calls you choose to join.',
    },
    target: [{ target: 'dmg', arch: ['universal'] }],
    artifactName: 'EcoGuardian-macOS-${version}-universal.${ext}',
    identity: null,
    hardenedRuntime: false,
    notarize: false,
  },
  dmg: {
    sign: false,
  },
};
