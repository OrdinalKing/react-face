const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';

  return {
    entry: './src/index.js',

    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: isProd ? 'assets/[name].[contenthash:8].js' : 'assets/[name].js',
      publicPath: '/'
    },

    resolve: {
      extensions: ['.js', '.jsx']
    },

    // face-api ships a bundled TF.js 4 that uses syntax webpack 4's parser cannot
    // read (optional chaining, nullish coalescing). We load the prebuilt IIFE from
    // public/vendor via a <script> tag instead, and map the import onto the global
    // it defines. Source code still writes a normal `import`.
    externals: {
      '@vladmandic/face-api': 'faceapi'
    },

    module: {
      rules: [
        {
          test: /\.jsx?$/,
          exclude: /node_modules/,
          use: 'babel-loader'
        },
        {
          test: /\.css$/,
          use: ['style-loader', 'css-loader']
        }
      ]
    },

    plugins: [
      new HtmlWebpackPlugin({
        template: 'public/index.html'
      }),
      new CopyWebpackPlugin({
        patterns: [
          { from: 'public/models', to: 'models' },
          { from: 'public/vendor', to: 'vendor' }
        ]
      })
    ],

    devServer: {
      // serves public/models and public/vendor at / during development
      contentBase: path.resolve(__dirname, 'public'),
      historyApiFallback: true,
      host: 'localhost',
      port: 3000,
      hot: true,
      stats: 'minimal',
      // forward API calls to the Express server so the browser sees one origin
      proxy: {
        '/api': {
          target: 'http://localhost:4000',
          changeOrigin: true
        }
      }
    },

    devtool: isProd ? 'source-map' : 'eval-cheap-module-source-map',

    performance: {
      // the vendored face-api bundle is copied, not bundled; nothing here is large
      hints: false
    }
  };
};
