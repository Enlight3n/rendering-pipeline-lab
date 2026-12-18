# Rendering Pipeline Lab

自学 CPU 软件光栅化管线的交互式图形学与数学证明笔记。零构建依赖，直接用浏览器双击打开 `index.html` 即可交互（支持深色 / 浅色双主题切换与本地偏好记忆）。

## 目录结构

```text
learn-cpu-rendering/
├── index.html                # 管线总览首页与章节子目录导览
├── vectors.html              # 第 1 章：向量、投影与左右手系
├── matrix.html               # 第 2 章：矩阵、正交求逆与法线逆转置
├── camera.html               # 第 3 章：相机姿态、Z→X→Y 与视图矩阵
├── projection.html           # 第 4 章：透视投影、非线性深度与连续视口
├── rasterization.html        # 第 5 章：光栅化、Top-Left 规则与透视校正插值
├── css/
│   └── site.css              # 深色 / 浅色双主题排版、定理框、辨析框样式
├── js/
│   ├── canvas-kit.js         # 高分屏 HiDPI 画布引擎、主题切换与侧边栏滚动高亮
│   ├── vectors.js            # 平面点积/叉积实验 + 3D 左右手系水平转台
│   ├── matrix.js             # 二维基向量拖拽实验 + 法线逆转置夹角对比
│   ├── camera.js             # 相机第一人称画面 / 外部观察相机三轴双模式
│   ├── projection.js         # 观察空间 / 齐次裁剪锥 / NDC 盒三空间对比 + 1/z 深度曲线
│   └── rasterization.js      # 左下原点像素网格/Top-Left 共享边实验 + 1/w 透视校正对照
```
