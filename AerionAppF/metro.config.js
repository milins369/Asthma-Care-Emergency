const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');
const exclusionList = require('metro-config/src/defaults/exclusionList');

const defaultConfig = getDefaultConfig(__dirname);

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  resolver: {
    blockList: exclusionList(
      [
        defaultConfig.resolver?.blockList,
        /\/android\/app\/\.cxx\/.*/,
        /\/android\/app\/build\/.*/,
        /\/android\/\.gradle\/.*/,
        /\/android\/build\/.*/,
        /\/node_modules\/.*\/android\/\.cxx\/.*/,
        /\/node_modules\/.*\/android\/build\/.*/,
      ].filter(Boolean),
    ),
  },
};

module.exports = mergeConfig(defaultConfig, config);
