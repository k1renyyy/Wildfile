import { merge } from 'webpack-merge';
import common from './webpack.common.js';
import HtmlWebpackPlugin from 'html-webpack-plugin';
export default merge(common, {
  mode: 'development',
  devtool: 'eval-cheap-module-source-map',
  devServer: { static: ['./'], open: false },
  plugins: [new HtmlWebpackPlugin({ template: './index.html' })],
});
