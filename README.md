# 2026年敬老节敬老宴寻座页

这是一个纯静态网页，不需要安装框架或构建工具，可直接部署到 GitHub Pages。

## 在线地址

https://weiqiumo-sketch.github.io/jinglao-seat-finder/

## 主要功能

- 按姓名查询台号和位号。
- 遇到重名时列出不同座位，由查询者按台号、位号选择。
- 从学校正门开始播放飞越场地的镜头动画。
- 到达后目标桌位持续发光闪烁。
- 不输出 Excel 中的联系电话，仅保留姓名、台号、位号和少量备注。

## 部署到 GitHub Pages

1. 新建一个 GitHub 仓库。
2. 将本目录内的全部文件上传到仓库根目录。
3. 打开仓库的 `Settings > Pages`。
4. 在 `Build and deployment` 中选择 `Deploy from a branch`。
5. 分支选择 `main`，目录选择 `/ (root)`，保存。
6. 等待 GitHub 生成访问地址。

页面使用相对路径，放在仓库根目录或普通子目录中均能正常打开。

## 更新座位数据

安装 Python 和 `openpyxl` 后，在项目根目录运行：

```powershell
python .\scripts\build_data.py --xlsx "路径\敬老宴厦边小组3队.xlsx"
```

脚本会重新生成 `data/seating.js`，并自动检查：

- 每个有姓名的座位是否都有台号。
- 所有台号是否都能在部署图上找到坐标。
- 最终人数、台号数量和重名情况。

如果学校正门位置或图纸坐标以后发生变化，请同步调整 `scripts/build_data.py` 中的 `gate` 和 `table_positions()`。

## 隐私说明

GitHub Pages 通常是公开网页。发布前请确认活动组织方同意公开展示姓名。当前数据只包含查询所需的姓名、台号和位号，不包含联系电话或联系人电话。
