// The Quran engine links into developer builds only. Android shares one
// package list across build types, so it loads the engine's package by name.
module.exports = {
  dependencies: {
    "@quran.ws/qvp-react-native": {
      platforms: {
        ios: { configurations: ["Debug"] },
        android: {
          buildTypes: ["debug"],
          packageImportPath: "import dev.nedaa.android.BuildTypePackage;",
          packageInstance: 'BuildTypePackage.load("ws.quran.qvp.rn.QvpPackage")',
        },
      },
    },
  },
};
