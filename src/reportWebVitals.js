// CRA 默认提供的性能指标采集函数。
// onPerfEntry 是外部传进来的回调，比如 console.log 或埋点上报函数。
const reportWebVitals = onPerfEntry => {
  // 只有传入函数时才按需加载 web-vitals。
  // 这样正常页面不会为了性能上报额外加载这部分代码。
  if (onPerfEntry && onPerfEntry instanceof Function) {
    import('web-vitals').then(({ getCLS, getFID, getFCP, getLCP, getTTFB }) => {
      // CLS：布局偏移；FID：首次输入延迟；FCP：首次内容绘制；
      // LCP：最大内容绘制；TTFB：首字节时间。
      // 面试里如果聊性能监控，可以把这些作为前端体验指标举例。
      getCLS(onPerfEntry);
      getFID(onPerfEntry);
      getFCP(onPerfEntry);
      getLCP(onPerfEntry);
      getTTFB(onPerfEntry);
    });
  }
};

export default reportWebVitals;
