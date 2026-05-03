import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

// React 18+ 的挂载方式：先根据 public/index.html 里的 #root 创建根节点。
const root = ReactDOM.createRoot(document.getElementById('root'));

// StrictMode 会在开发环境额外检查一些潜在问题。
// 比如副作用是否可重复执行，这对 Worker、timer、事件监听这类逻辑尤其有帮助。
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// 性能指标上报入口。
// 当前 demo 不需要真正上报，所以不传 callback；如果要调试性能，可以改成 reportWebVitals(console.log)。
reportWebVitals();
