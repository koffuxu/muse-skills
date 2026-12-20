---
name: character-reference-sheet
description: 用一张人物参考图生成三张专业角色参考表（面部八角度、全身转身八角度、发型八变化），中文标注，4×2 网格。用户给人物图并要求角色参考表/三视图/定妆参考时使用。
---

# 角色参考表生成技能

## 输入
- 一张人物参考图（身份权威参考）。
- 可选：服装偏好、标注语言（默认简体中文）。

## 流程
1. 以参考图为唯一身份来源，提取面部几何、比例、表观年龄、皮肤、头发、骨骼结构、身体比例与可识别特征。不预设性别、年龄、族裔、发色、身高、体型或画风，全部从参考图提取。
2. 分三次生成三张独立参考表，每张 4×2 网格、灰色背景、柔和影棚光、同等比例、中文标注：
   - FACE-01 面部参考：正面、左侧45度、右侧45度、左侧面、右侧面、仰角、俯角、微笑。
   - BODY-01 全身转身参考：正面、左前45度、左侧面、左后45度、背面、右后45度、右侧面、右前45度；每格头到脚完整入画留边距，中性站姿，简单不透明参考服装（默认浅奶油针织短袖 + 浅蓝高腰直筒牛仔裤 + 白色运动鞋，避免黑白素雅搭配）。
   - HAIR-01 发型参考：原发型 + 七种变化发型，每格脸部身份、表情、构图、光线一致，只换发型，标签写中文发型名。
3. 每张生成后回读检查：网格数、标签语言、BODY 是否全身入画（脚被裁就重出并强调留边距）、脸是否漂移。
4. 交付三张图，说明与原图的一致性与已知瑕疵。

## 铁律
- 不美化、不重新设计、不理想化、不改脸、不改体型；未见细节保守推断。
- 每类只变一个控制变量；同一人、同一张脸、同一表观年龄、同一骨骼与身体比例。
- 保留原图视觉媒介与渲染特征（写实图出写实表）。
- 三类不合并成一张；恰好三张独立高清图。

## 核心提示词（英文原版）
Use the uploaded images as the authoritative character identity references.
Extract the original character's facial geometry, facial proportions, apparent age, skin characteristics, hair characteristics, skeletal structure, body proportions, and recognizable physical features.
Reconstruct the same individual into three independent professional character reference sheets:
1. FACE-01: Eight facial views, including front, left and right 45-degree views, left and right profiles, upward angle, downward angle, and a subtle smile.
2. BODY-01: Eight full-body turnaround views at 45-degree rotational intervals, using neutral standing poses and simple opaque fitted reference clothing.
3. HAIR-01: Eight hairstyle variations, including the original hairstyle and seven alternative hairstyles, with identical facial identity, expression, framing, and lighting.
Use standardized neutral gray backgrounds, uniform soft studio lighting, consistent camera perspective, equal character scale, clear grid layouts, and accurate view labels.
Preserve the original image's visual medium and rendering characteristics.
All character-specific attributes must be extracted from the uploaded references. Do not predefine gender, age, ethnicity, facial features, hair color, height, body type, or artistic style.
Do not beautify, redesign, idealize, or reinterpret the character. Reconstruct unseen details conservatively from available visual evidence.
Change only the controlled variable within each reference category.
Same individual, same face, same apparent age, same skeletal structure, same body proportions.
No identity drift, no facial redesign, no body reshaping, no unwanted stylistic conversion.
Output exactly three separate high-resolution images, one per reference category, each using a 4 × 2 grid. Do not combine the three categories into a single image.

## 实测经验（2026-12-15）
- BODY 第一版常裁到大腿，须在提示词里明确「头到脚完整入画留边距、腿脚完整可见」。
- 中文标注须明确「所有文字简体中文、禁止英文」，编号 FACE/BODY/HAIR 可保留。
- 黑白参考服装显素雅，默认换浅色针织 + 浅蓝牛仔裤 + 白鞋。
