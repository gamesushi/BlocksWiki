# 日韩美妆精选

2026-12-28 编辑选品。日系 39 件，韩系 61 件。地区表示品牌归属，不能据此判断产地、购买地或销售版本。韩系集中在 COSRX 和 Beauty of Joseon 两个品牌，日系覆盖七个品牌。这批选品反映资料覆盖范围，不能用来推断市场份额。

## 选品与核对

参考[剧星传媒发布的日韩美妆趋势研究](https://www.sohu.com/a/1067697416_549636)选择底妆、眉眼和唇妆等主题，另补充防晒、清洁和护肤品。该研究讨论妆容趋势，不能证明下列单品的热度。

[小红书开放平台的授权范围](https://openaccount.xiaohongshu.com/docs/scope)将话题热门笔记展示列为内测。本版未采集笔记、用户信息或互动量，也没有按热度排序。若接入获准用于选品的汇总数据，单独记录来源、统计周期、指标口径、使用范围和候选名称。先匹配品牌、原名和版本，再到官网核对，匹配不唯一的条目留待复查。

表中中文名为编辑整理的检索别名。点击原名可核对规格和部分成分。花王旗下品牌链接指向日本官方商城，SHISEIDO 使用美国官网，其余使用各品牌国际站。不同规格和色号合计一件，表内记录所选页面的版本。核对日期沿用各批次资料的记录，成分仅列举部分项目。

## 从趋势线索找到官网

有权使用汇总数据时，在 api 目录运行 `node scripts/match-jpkr-trends.cjs /path/to/aggregates.json`。输入文件按单一指标和统计时间段组织。以下是字段说明，文件中无需包含笔记、账号或作者资料。

| JSON 字段 | 内容 |
|---|---|
| `source` | 数据来源或授权导出批次 |
| `from`、`to` | 统计起止日期，格式为 YYYY-MM-DD |
| `metric` | 当前批次的指标名称和口径 |
| `rows` | 数组，每条含品牌 `brand`、单品原名或中文别名 `name` 和非负数值 `value` |

工具按指标降序输出候选。品牌和名称唯一匹配时，`verify` 附上待复查的官网链接和上次核对日期。重名或无匹配时返回 `ambiguous` 或 `unmatched`，不猜测链接。该步骤只在本地查询目录，不连接平台、不自动发布。不同别名可能对应同一款，人工核对后再去重。

## 本地运行

按 [README](../README.md#local-development) 安装两端依赖并配置密钥。后端初始化和启动在同一个终端执行。

```sh
cd api
npm run seed:jpkr
npm run start:jpkr
```

前端在另一个终端执行。

```sh
cd web
STRAPI_URL=http://127.0.0.1:1339 npm run build
npm run start:jpkr
```

打开[日韩美妆首页](http://127.0.0.1:3001/zh)。独立库位于 `api/.tmp/beauty-jpkr.db`，不会迁移原库的用户、地址、历史、站外评论或图片。首次导入需要空目录，成功后重跑会跳过。如果要重新执行初始化命令，请先停止日韩版 API。原库仍使用原来的启动方式。

数据见[单品清单](../api/scripts/beauty-jpkr.json)和[专题规则](../api/scripts/beauty-jpkr.cjs)。在 api 目录运行 `npm run test:beauty` 可检查域名、路径、引用、重复初始化和冲突保护。离线测试无法发现官网下架或配方变化。

## 单品官网索引

### 日系 · ALLIE（4）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 防晒凝胶EX SPF50+ PA++++ | [クロノビューティ ジェルUV EX](https://www.kao-kirei.com/ja/item/kbb/allie/4973167057742/) | 90 g | 2026-12-28 |
| 柔滑防晒凝胶 SPF50+ PA++++ | [クロノビューティ スムースジェルUV](https://www.kao-kirei.com/ja/item/kbb/allie/4973167525364/) | 60 g | 2026-12-28 |
| 面部防晒凝胶EX SPF50+ PA++++ | [クロノビューティ フェイシャルジェルUV EX](https://www.kao-kirei.com/ja/item/kbb/allie/4973167057780/) | 60 g | 2026-12-28 |
| 防晒乳EX SPF50+ PA++++ | [クロノビューティ ミルクUV EX](https://www.kao-kirei.com/ja/item/kbb/allie/4973167053140/) | 60 mL | 2026-12-28 |

### 日系 · Bioré（4）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 水感防晒喷雾 SPF50 PA++++ | [UV アクアリッチ アクアプロテクトミスト](https://www.kao-kirei.com/ja/item/khg/bioresarasarauv/4901301416438/) | 60 mL | 2026-12-28 |
| 水感防晒精华 SPF50+ PA++++ | [UV アクアリッチ ウォータリーエッセンス](https://www.kao-kirei.com/ja/item/khg/bioresarasarauv/4901301447647/) | 70 g | 2026-12-28 |
| 水感防晒凝露 SPF50+ PA++++ | [UV アクアリッチ ウォータリージェル](https://www.kao-kirei.com/ja/item/khg/bioresarasarauv/4901301413253/) | 70 mL | 2026-12-28 |
| 黑色卸妆凝胶 | [おうちdeエステ メイク落とし ブラックジェル](https://www.kao-kirei.com/ja/item/khg/biore/4901301416919/) | 200 g | 2026-12-28 |

### 日系 · Curél（10）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 润浸保湿卸妆凝胶 | [ジェルメイク落とし](https://www.kao-kirei.com/ja/item/kbb/curel/4901301236203/) | 130 g | 2026-12-28 |
| 深层保湿喷雾 | [ディープモイスチャースプレー](https://www.kao-kirei.com/ja/item/kbb/curel/4901301379924/) | 250 g | 2026-12-28 |
| 棒状润唇膏 | [リップケア クリーム](https://www.kao-kirei.com/ja/item/kbb/curel/4901301251589/) | 4.2 g | 2026-12-28 |
| 罐装修护润唇膏 | [リップケア バーム](https://www.kao-kirei.com/ja/item/kbb/curel/4901301364869/) | 4.2 g | 2026-12-28 |
| 润浸保湿面霜 | [潤浸保湿 フェイスクリーム](https://www.kao-kirei.com/ja/item/kbb/curel/4901301236210/) | 40 g | 2026-12-28 |
| 润浸保湿修护眼霜 | [潤浸保湿 モイストリペアアイクリーム](https://www.kao-kirei.com/ja/item/kbb/curel/4901301382528/) | 25 g | 2026-12-28 |
| 润浸保湿修护面膜 | [潤浸保湿 モイストリペアシートマスク](https://www.kao-kirei.com/ja/item/kbb/curel/4901301395092/) | 4 片 × 27 mL | 2026-12-28 |
| 润浸保湿乳液 | [潤浸保湿 乳液](https://www.kao-kirei.com/ja/item/kbb/curel/4901301236173/) | 120 mL | 2026-12-28 |
| 润浸保湿化妆水III | [潤浸保湿 化粧水 IIIとてもしっとり](https://www.kao-kirei.com/ja/item/kbb/curel/4901301236180/) | 150 mL | 2026-12-28 |
| 润浸保湿泡沫洁面凝胶 | [潤浸保湿 泡ジェル洗顔料](https://www.kao-kirei.com/ja/item/kbb/curel/4901301458964/) | 200 g | 2026-12-28 |

### 日系 · KATE（11）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 立体染眉膏BR-1 | [3DアイブロウカラーZ BR-1](https://www.kao-kirei.com/ja/item/kbb/kate/4973167553626/) | 6.3 g | 2026-12-28 |
| 轻盈粉底液00 | [エアリーチェンジリキッド 00](https://www.kao-kirei.com/ja/item/kbb/kate/4973167038062/) | 25 mL | 2026-12-28 |
| 持妆粉饼00 | [カバーシールド パウダーファンデーション 00](https://www.kao-kirei.com/ja/item/kbb/kate/4973167005972/) | 9 g | 2026-12-28 |
| 果冻液体腮红PK-2 | [ジュレリープチーク PK-2](https://www.kao-kirei.com/ja/item/kbb/kate/4973167084724/) | 4 g | 2026-12-28 |
| 极细眼线液EX4.0黑色 | [スーパーシャープライナーEX4.0 BK-1](https://www.kao-kirei.com/ja/item/kbb/kate/4973167534540/) | 0.5 mL | 2026-12-28 |
| 虚拟肌粉底液04 | [バーチャルスキンメイカー 04](https://www.kao-kirei.com/ja/item/kbb/kate/4973167712214/) | 25 mL | 2026-12-28 |
| 半哑光定妆散粉Z | [フェイスパウダーZ セミマット](https://www.kao-kirei.com/ja/item/kbb/kate/4973167828502/) | 6 g | 2026-12-28 |
| 立体四色眼影BE-1 | [ポッピングシルエットシャドウ BE-1](https://www.kao-kirei.com/ja/item/kbb/kate/4973167526248/) | 3.6 g | 2026-12-28 |
| 怪兽唇膏03 | [リップモンスター 03](https://www.kao-kirei.com/ja/item/kbb/kate/4973167820193/) | 3 g | 2026-12-28 |
| 水晶怪兽唇釉CP01 | [リップモンスター クリスタルポッド CP01](https://www.kao-kirei.com/ja/item/kbb/kate/4973167019535/) | 6 g | 2026-12-28 |
| 镜光怪兽唇膏G01 | [リップモンスター ツヤバース G01](https://www.kao-kirei.com/ja/item/kbb/kate/4973167553442/) | 1.6 g | 2026-12-28 |

### 日系 · Primavista（2）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 防晒妆前乳EX米色 | [スキンプロテクトベース 皮脂くずれ防止 UV50 EX ベージュ](https://www.kao-kirei.com/ja/item/kbb/primavista/4901301455697/) | 25 mL | 2026-12-28 |
| 持妆打底乳 | [ファンデブースト＜皮脂くずれ防止＞](https://www.kao-kirei.com/ja/item/kbb/primavista/4901301419569/) | 25 mL | 2026-12-28 |

### 日系 · SHISEIDO（5）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 盼丽风姿眼霜 | [Benefiance Wrinkle Smoothing Eye Cream](https://www.shiseido.com/us/en/benefiance-wrinkle-smoothing-eye-cream-0768614208570.html) | 15 mL | 2026-12-28 |
| 清润卸妆油 | [Essentials Perfect Cleansing Oil](https://www.shiseido.com/us/en/essentials-perfect-cleansing-oil-0729238227361.html) | 180 / 300 mL | 2026-12-28 |
| 墨黑睫毛膏 | [ImperialLash MascaraInk](https://www.shiseido.com/us/en/imperiallash-mascaraink---sumi-black-0730852147706.html) | 8.5 g | 2026-12-28 |
| 柔肤水 | [Treatment Softener](https://www.shiseido.com/us/en/treatment-softener-0730852233492.html) | 150 / 300 mL | 2026-12-28 |
| 红腰子精华 | [Ultimune Power Infusing Serum](https://www.shiseido.com/us/en/ultimune-power-infusing-serum-0729238224506.html) | 30 / 50 / 75 / 120 mL | 2026-12-28 |

### 日系 · SOFINA iP（3）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 碳酸泡沫打底精华 | [ベースケア セラム＜土台美容液＞](https://www.kao-kirei.com/ja/item/kbb/sofina-ip/4901301412829/) | 90 g | 2026-12-28 |
| 毛孔清洁凝胶 | [ポア クリアリング ジェル ウォッシュ](https://www.kao-kirei.com/ja/item/kbb/sofina-ip/4901301398505/) | 30 g | 2026-12-28 |
| 角层护理基础化妆液 | [角層トリートメント 基礎化粧液](https://www.kao-kirei.com/ja/item/kbb/sofina-ip/4901301422941/) | 160 mL | 2026-12-28 |

### 韩系 · Beauty of Joseon（18）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| 杏花去角质凝胶 | [Apricot Blossom Peeling Gel](https://beautyofjoseon.com/products/apricot-blossom-peeling-gel) | 100 mL | 2026-12-26 |
| 绿茶泛醇精华 | [Calming Barrier Serum](https://beautyofjoseon.com/products/calming-barrier-serum) | 30 mL | 2026-12-27 |
| 王朝面霜 | [Dynasty Cream](https://beautyofjoseon.com/products/dynasty-cream) | 30 / 50 / 100 mL | 2026-12-26 |
| 人参卸妆油 | [Ginseng Cleansing Oil](https://beautyofjoseon.com/products/ginseng-cleansing-oil) | 210 mL | 2026-12-26 |
| 人参精华水 | [Ginseng Essence Water](https://beautyofjoseon.com/products/ginseng-essence-water) | 150 mL | 2026-12-26 |
| 大米熊果苷精华 | [Glow Deep Serum](https://beautyofjoseon.com/products/glow-deep-serum-rice-alpha-arbutin) | 30 / 60 mL | 2026-12-27 |
| 大米双层精华水 | [Glow Replenishing Rice Milk](https://beautyofjoseon.com/products/glow-replenishing-rice-milk) | 150 mL | 2026-12-26 |
| 蜂胶烟酰胺精华 | [Glow Serum : Propolis + Niacinamide](https://beautyofjoseon.com/products/glow-serum-propolis-niacinamide) | 30 / 60 mL | 2026-12-26 |
| 青梅洁面凝胶 | [Green Plum Refreshing Cleanser](https://beautyofjoseon.com/products/green-plum-refreshing-cleanser) | 100 / 200 mL | 2026-12-26 |
| 青梅双酸化妆水 | [Green Plum Refreshing Toner : AHA + BHA](https://beautyofjoseon.com/products/green-plum-refreshing-toner-aha-bha) | 150 mL | 2026-12-26 |
| 大米蜂蜜面膜 | [Ground Rice and Honey Glow Mask](https://beautyofjoseon.com/products/ground-rice-and-honey-glow-mask) | 150 mL | 2026-12-26 |
| 积雪草维C精华 | [Light On Serum : Centella + Vita C](https://beautyofjoseon.com/products/light-on-serum-centella-vita-c) | 30 mL | 2026-12-26 |
| 大米卸妆膏 | [Radiance Cleansing Balm](https://beautyofjoseon.com/products/radiance-cleansing-balm) | 100 mL | 2026-12-26 |
| 红豆毛孔泥膜 | [Red Bean Refreshing Pore Mask](https://beautyofjoseon.com/products/red-bean-refreshing-pore-mask) | 140 mL | 2026-12-26 |
| 红豆保湿凝胶 | [Red Bean Water Gel](https://beautyofjoseon.com/products/red-bean-water-gel) | 100 mL | 2026-12-26 |
| 人参视黄醛眼部精华 | [Revive Eye Serum : Ginseng + Retinal](https://beautyofjoseon.com/products/revive-eye-serum-ginseng-retinal) | 30 mL | 2026-12-26 |
| 人参视黄醇面霜 | [Revive Firming Moisturizer](https://beautyofjoseon.com/products/revive-firming-moisturizer) | 60 mL | 2026-12-27 |
| 人参蜗牛精华 | [Revive Serum : Ginseng + Snail Mucin](https://beautyofjoseon.com/products/revive-serum-ginseng-snail-mucin) | 30 / 60 mL | 2026-12-26 |

### 韩系 · COSRX（43）

| 中文检索名 | 官网单品页 | 规格 | 核对日期 |
|---|---|---|---|
| PDRN维生素原B5化妆水 | [5 PDRN B5 Vital Soothing Toner](https://www.cosrx.com/products/cosrx-5-pdrn-b5-vital-soothing-toner) | 80 / 280 mL | 2026-12-26 |
| PDRN胶原精华 | [5 PDRN Collagen Intense Vitalizing Serum](https://www.cosrx.com/products/cosrx-5-pdrn-collagen-intense-vitalizing-serum) | 50 / 100 mL | 2026-12-26 |
| PDRN透明质酸水凝面膜 | [5 PDRN Hyaluronic Acid Vital Hydrating Hydrogel Mask](https://www.cosrx.com/products/cosrx-5-pdrn-hyaluronic-acid-vital-hydrating-hydrogel-mask) | 1 / 3 片 | 2026-12-26 |
| 五肽B5润唇膏 | [5 Peptide B5 Sensitive Repair Salve Lip Balm](https://www.cosrx.com/products/5-peptide-b5-sensitive-repair-salve-lip-balm) | 12 g | 2026-12-27 |
| 五肽神经酰胺唇膜 | [5 Peptide Ceramide Barrier Comfort Lip Mask](https://www.cosrx.com/products/5-peptide-ceramide-barrier-comfort-lip-mask) | 12 g | 2026-12-27 |
| 五肽胶原润色唇部精华 | [5 Peptide Collagen Tinted Lip Fill Treatment](https://www.cosrx.com/products/5-peptide-collagen-tinted-lip-fill-treatment) | 12 g | 2026-12-27 |
| 果酸7去角质液 | [AHA 7 Whitehead Power Liquid](https://www.cosrx.com/products/aha-7-whitehead-power-liquid-copy) | 100 mL | 2026-12-26 |
| AHA/BHA化妆水 | [AHA/BHA Clarifying Treatment Toner](https://www.cosrx.com/products/aha-bha-clarifying-treatment-toner-new) | 150 mL | 2026-12-26 |
| 蜗牛92面霜 | [Advanced Snail 92 All in One Cream](https://www.cosrx.com/products/advanced-snail-92-all-in-one-cream) | 50 / 100 g | 2026-12-26 |
| 蜗牛96精华水 | [Advanced Snail 96 Mucin Power Essence](https://www.cosrx.com/products/advanced-snail-96-mucin-power-essence-new-original) | 100 mL | 2026-12-27 |
| 蜗牛洁面凝胶 | [Advanced Snail Mucin Gel Cleanser](https://www.cosrx.com/products/advanced-snail-mucin-gel-cleanser) | 50 / 150 mL | 2026-12-26 |
| 蜗牛多肽眼霜 | [Advanced Snail Peptide Eye Cream](https://www.cosrx.com/products/advanced-snail-peptide-eye-cream) | 25 mL | 2026-12-27 |
| 蜗牛双管精华 | [Advanced Snail Radiance Dual Essence](https://www.cosrx.com/products/advanced-snail-radiance-dual-essence) | 80 mL | 2026-12-27 |
| 壬二酸B5面霜 | [Azelaic Acid 10 B5 Redness Soothing Cream](https://www.cosrx.com/products/cosrx-azelaic-acid10-b5-redness-soothing-cream) | 30 mL | 2026-12-26 |
| 黑头护理化妆水 | [BHA Blackhead Power Liquid](https://www.cosrx.com/products/bha-blackhead-power-liquid) | 100 mL | 2026-12-27 |
| 蜂胶轻盈面霜 | [Full Fit Propolis Light Cream](https://www.cosrx.com/products/full-fit-propolis-light-cream) | 65 mL | 2026-12-27 |
| 蜂胶安瓶精华 | [Full fit Propolis Light Ampoule](https://www.cosrx.com/products/full-fit-propolis-light-ampoule-copy) | 30 mL | 2026-12-26 |
| 酵母95精华水 | [Galactomyces 95 Tone Balancing Essence](https://www.cosrx.com/products/galactomyces-95-tone-balancing-essence) | 100 mL | 2026-12-27 |
| 透明质酸保湿面霜 | [Hyaluronic Acid Intensive Cream](https://www.cosrx.com/products/hyaluronic-acid-intensive-cream) | 100 g | 2026-12-27 |
| 绿茶水润凝霜 | [Hydrium Green Tea Aqua Soothing Gel Cream](https://www.cosrx.com/products/hydrium-green-tea-aqua-soothing-gel-cream) | 50 mL | 2026-12-27 |
| 三重透明质酸安瓶 | [Hydrium Triple Hyaluronic Moisture Ampoule](https://www.cosrx.com/products/hydrium-triple-hyaluronic-moisture-ampoule) | 40 mL | 2026-12-27 |
| 三重透明质酸洁面 | [Hydrium Triple Hyaluronic Moisturizing Cleanser](https://www.cosrx.com/products/triple-hyaluronic-moisturizing-cleanser) | 150 mL | 2026-12-27 |
| 神经酰胺夜间唇膜 | [Lip Sleep - Balancium Ceramide Lip Butter Sleeping Mask](https://www.cosrx.com/products/lip-sleep-balancium-ceramide-lip-butter-sleeping-mask) | 20 g | 2026-12-27 |
| 低酸度早安洁面凝胶 | [Low pH Good Morning Gel Cleanser](https://www.cosrx.com/products/low-ph-good-morning-gel-cleanser) | 50 / 150 mL | 2026-12-26 |
| 低酸度烟酰胺卸妆水 | [Low pH Niacinamide Micellar Cleansing Water](https://www.cosrx.com/products/low-ph-niacinamide-micellar-cleansing-water) | 400 / 100 mL | 2026-12-27 |
| 毛孔清洁棉片 | [One Step Original Blemish Pore Clear Pad](https://www.cosrx.com/products/one-step-original-blemish-pore-clear-pad) | 100 片 / 300 mL | 2026-12-26 |
| 多肽胶原精华棉片 | [One Step Original Peptide Collagen Lifting Glow Pad](https://www.cosrx.com/products/one-step-original-peptide-collagen-lifting-glow-pad) | 100 片 / 300 mL | 2026-12-27 |
| 红米肌醇洗去式精华 | [RED RICE INOSITOL Exfoliating Care Pore Wash-Off Peel Serum](https://www.cosrx.com/products/cosrx-red-rice-inositol-exfoliating-care-pore-peel-serum) | 80 mL | 2026-12-26 |
| 红米肌醇洁面 | [RED RICE INOSITOL Pore Clarifying Deep Cleanser](https://www.cosrx.com/products/cosrx-red-rice-inositol-pore-clarifying-deep-cleanser) | 150 mL | 2026-12-26 |
| ABC日常化妆水 | [Refresh ABC Daily Toner (AHA BHA Vitamin C)](https://www.cosrx.com/products/refresh-abc-daily-toner-aha-bha-vitamin-c) | 280 / 150 / 50 mL | 2026-12-27 |
| 水杨酸日常洁面 | [Salicylic Acid Daily Gentle Cleanser](https://www.cosrx.com/products/salicylic-acid-daily-gentle-cleanser) | 150 / 50 mL | 2026-12-27 |
| 六肽打底精华 | [The 6 Peptide Skin Booster Serum](https://www.cosrx.com/products/the-6-peptide-skin-booster-serum-bundle) | 150 mL | 2026-12-26 |
| 复合酸护理精华 | [The AHA 2 BHA 2 Blemish Treatment Serum](https://www.cosrx.com/products/the-aha-2-bha-2-blemish-treatment-serum) | 50 g | 2026-12-27 |
| 四酸去角质液 | [The AHA BHA PHA LHA 35 Peel](https://www.cosrx.com/products/the-aha-bha-pha-lha-35-peel) | 30 mL | 2026-12-27 |
| α熊果苷精华 | [The Alpha-Arbutin 2 Discoloration Care Serum](https://www.cosrx.com/products/the-alpha-arbutin-2-discoloration-care-serum) | 50 mL | 2026-12-27 |
| 蓝肽补骨脂酚喷雾 | [The Blue Peptide Bakuchiol Hydra Plump Boosting Mist](https://www.cosrx.com/products/cosrx-the-blue-peptide-bakuchiol-hydra-plump-boosting-mist-bundle) | 100 mL | 2026-12-26 |
| 蓝肽补骨脂酚面霜 | [The Blue Peptide Bakuchiol Plump Bounce Cream](https://www.cosrx.com/products/the-blue-peptide-bakuchiol-plump-bounce-cream) | 50 mL | 2026-12-26 |
| 蓝肽补骨脂酚精华 | [The Blue Peptide Bakuchiol Plump Glow Serum](https://www.cosrx.com/products/cosrx-the-blue-peptide-bakuchiol-plump-glow-serum) | 50 mL | 2026-12-26 |
| 神经酰胺保湿霜 | [The Ceramide Skin Barrier Moisturizer](https://www.cosrx.com/products/the-ceramide-skin-barrier-moisturizer) | 80 mL | 2026-12-26 |
| 神经酰胺保湿喷雾 | [The Ceramide Skin Barrier Moisturizing Mist](https://www.cosrx.com/products/cosrx-the-ceramide-skin-barrier-moisturizing-mist) | 120 mL | 2026-12-27 |
| 多肽胶原水凝眼膜 | [The Peptide Collagen Hydrogel Eye Patch](https://www.cosrx.com/products/the-peptide-collagen-hydrogel-eye-patch) | 60 片 / 85 g | 2026-12-26 |
| 维生素C23精华 | [The Vitamin C 23 Serum](https://www.cosrx.com/products/the-vitamin-c-23-serum) | 20 mL | 2026-12-27 |
| 维生素E防晒乳 | [Vitamin E Vitalizing Sunscreen SPF 50+](https://www.cosrx.com/products/vitamin-e-vitalizing-sunscreen-spf-50) | 50 mL | 2026-12-27 |

## 在本地恢复审核过的图文资料

基础目录只含名称、分类、规格、部分成分和来源。需要完整图文时，先把本地保存的资料包放在 `api/.local/jpkr-details.json`。该目录不随 Git 分发，备份时应和 SQLite 文件一并保存。资料包仅引用品牌商品图片，未获授权的图片与本地资料不随公开部署发布。

停止日韩版 API，在 api 目录运行以下命令。初次建库需先执行 `npm run seed:jpkr`。已有目录请先备份，备份文件名按实际批次选用。

```sh
sqlite3 .tmp/beauty-jpkr.db ".backup '.tmp/beauty-jpkr-backup-$(date +%Y%m%d%H%M%S).db'"
npm run enrich:jpkr
npm run start:jpkr
```

脚本按官网 URL 精确匹配，不修改已有单品地址。若缺少记录、有重复或人工编辑，整批中止。首次写入会保留第一版并生成第二版快照，重复运行直接跳过。图片地址保存在首个图片块，单品页在资料卡上显示一次。旧库内的对比链接按目标单品的官网 URL 重建，未收录的对比对象只保留文字。

资料包为以官网 URL 为键的 JSON 对象。每项含 `image`、`price`、`currency`、`checkedOn`、`description`、`usage`、`composition`，并用 `priceSize` 或 `sourceNote` 说明规格和价格来源。花王日本商城使用日元含税价，资生堂美国站使用所选规格美元价，韩系参考价按原图文资料的美元选项恢复。标价会随时间和促销变化。成分表沿用官网语言，具体以销售版本和包装标注为准。
