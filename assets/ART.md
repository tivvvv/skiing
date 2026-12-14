# 雪线之上 - 美术资源

## 天幕纹理

两张远景纹理由 ImageGen 生成, 构建时嵌入离线网页.

- [range.png](range.png) 用于晴空和飘雪, 展现日光下的雪峰与谷底云层.
- [dusk.png](dusk.png) 用于晚霞, 展现落日下的山脊与远处的薄雾.

极光, 月亮和星空由着色器实时绘制.

## 勃朗峰山群

中远景使用 [Copernicus GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) 的 [N45 E006 高程瓦片](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N45_00_E006_00_DEM/Copernicus_DSM_COG_10_N45_00_E006_00_DEM.tif), 由 [AWS Open Data](https://registry.opendata.aws/copernicus-dem/) 提供. 地形已裁切, 重采样, 缩放, 在可玩区域附近做了过渡. 游戏中的路线, 植被, 光照和天气由程序设计, 不能用作雪场地图或路线导航.

> produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

数据许可方, 欧盟, 欧洲航天局及参与数据制作和交付的其他主体均不对使用这些数据产生的后果承担责任.

`massif.bin` 是离线使用的地形数据, 1025 x 897 个采样点, 按行布局. 每点前两个字节是以 0.25 米为单位的小端无符号高程, 后两字节为两种光线方向的地平线角度. 25 米为重采样间距, 原始数据的精度不变. 可在安装了 NumPy 与 Pillow 的 Python 环境中运行 `python3 tools/massif.py <原始瓦片路径>` 重建. 日常运行和构建直接使用仓库里的数据.
