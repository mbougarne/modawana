const path = require('node:path');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

class AssetManifestPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap('AssetManifestPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'AssetManifestPlugin',
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT,
        },
        () => {
          const files = compilation.entrypoints.get('app').getFiles();
          // Every entrypoint other than the SPA is a host-owned island bundle
          // for server-rendered pages (ADR 0002), listed so the Go server can
          // emit it only on pages that need it.
          const islands = {};
          for (const name of [...compilation.entrypoints.keys()].sort()) {
            if (name !== 'app') {
              islands[name] = compilation.entrypoints
                .get(name)
                .getFiles()
                .filter((f) => !f.endsWith('.map'))
                .map((f) => '/' + f);
            }
          }
          const manifest = {
            version: 1,
            assets: Object.keys(compilation.assets)
              .filter(
                (f) =>
                  f.startsWith('assets/') && !f.endsWith('.LICENSE.txt') && !f.endsWith('.map'),
              )
              .sort()
              .map((f) => '/' + f),
            scripts: files.filter((f) => f.endsWith('.js')).map((f) => '/' + f),
            styles: files.filter((f) => f.endsWith('.css')).map((f) => '/' + f),
            ...(Object.keys(islands).length ? { islands } : {}),
          };
          compilation.emitAsset(
            'manifest.json',
            new compiler.webpack.sources.RawSource(JSON.stringify(manifest)),
          );
        },
      );
    });
  }
}
// A managed build can compile an admin extension, such as the Pro Builder
// module, into the bundle. The open-source build resolves to an empty module.
// Relative paths are resolved from the repository root.
const builderExtension = process.env.MODAWANA_BUILDER_EXTENSION
  ? path.resolve(__dirname, '..', process.env.MODAWANA_BUILDER_EXTENSION)
  : path.resolve(__dirname, 'src/builder/none.ts');

module.exports = (_, argv) => ({
  context: __dirname,
  entry: {
    app: './src/main.tsx',
    katex: './src/islands/katex.ts',
    'public-controls': './src/islands/publicControls.ts',
    'reader-learning': './src/islands/readerLearning.tsx',
    'store-checkout': './src/islands/storeCheckout.tsx',
  },
  output: {
    path: path.resolve(process.env.MODAWANA_FRONTEND_OUT || path.resolve(__dirname, 'dist')),
    filename: 'assets/[name].[contenthash].js',
    assetModuleFilename: 'assets/[name].[contenthash][ext]',
    publicPath: '/',
    clean: true,
  },
  devtool: argv.mode === 'production' ? false : 'source-map',
  resolve: {
    alias: {
      '@ui': path.resolve(__dirname, '../ui/src'),
      '@modawana/app': path.resolve(__dirname, 'src'),
      '@modawana/builder-extension': builderExtension,
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
    },
    extensions: ['.tsx', '.ts', '.js'],
    modules: [path.resolve(__dirname, 'node_modules'), 'node_modules'],
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        include: [
          path.resolve(__dirname, 'src'),
          path.resolve(__dirname, '../ui/src'),
          path.dirname(builderExtension),
        ],
        use: 'ts-loader',
      },
      {
        test: /\.css$/,
        use: [
          MiniCssExtractPlugin.loader,
          {
            loader: 'css-loader',
            options: { modules: { auto: /\.module\.css$/, namedExport: false } },
          },
        ],
      },
      { test: /\.(woff2|png|jpe?g|webp|svg)$/, type: 'asset/resource' },
    ],
  },
  plugins: [
    new MiniCssExtractPlugin({ filename: 'assets/[name].[contenthash].css' }),
    new AssetManifestPlugin(),
  ],
});
