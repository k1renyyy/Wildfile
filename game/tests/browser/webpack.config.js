import HtmlWebpackPlugin from 'html-webpack-plugin';
export default {
  mode:'development',
  entry:'./tests/browser/cases.js',
  output:{filename:'fixture.js'},
  devtool:false,
  devServer:{host:'127.0.0.1',port:4184,static:['./'],hot:false,liveReload:false},
  plugins:[new HtmlWebpackPlugin({template:'./index.html'})],
};
