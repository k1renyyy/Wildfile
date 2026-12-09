import { merge } from 'webpack-merge';
import common from './webpack.common.js';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import CopyPlugin from 'copy-webpack-plugin';
export default merge(common, {
  mode: 'production',
  output: { filename: 'js/[name].[contenthash:10].js', publicPath: './' },
  optimization: { splitChunks: { chunks: 'all' } },
  plugins: [
    new HtmlWebpackPlugin({ template: './index.html' }),
    new CopyPlugin({
      patterns: [
        { from: 'css', to: 'css' },
        { from: 'assets/field', to: 'assets/field' },
        { from: 'THIRD_PARTY_LICENSES.txt', to: 'THIRD_PARTY_LICENSES.txt' },
      ],
    }),
  ],
});
