module.exports = {
  preset: '@react-native/jest-preset',
  // The package ships untranspiled modules that need the native side; tests use a map in memory.
  moduleNameMapper: {
    '^@react-native-async-storage/async-storage$': '<rootDir>/__mocks__/asyncStorage.js',
  },
};
