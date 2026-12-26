"""一次性脚本：为分类模板（美妆）与浏览页补充 11 种语言的文案。幂等：已存在的键不覆盖。"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'messages'

REGIONS = ['日系', '韩系', '台系', '欧美', '国货', '其他']
SKIN = ['dry', 'oily', 'combination', 'sensitive', 'normal']
FIELDS = ['brand', 'name', 'line', 'series', 'categoryPath', 'region', 'price', 'currency', 'volume',
          'skinTypes', 'ingredients', 'tags', 'productUrl']
HINTS = ['categoryPath', 'tags', 'ingredients']
BROWSE = ['itemCount', 'sortScore', 'sortNew', 'category', 'subcategory', 'all', 'empty',
          'structuredInfo', 'templateLabel', 'templateNone', 'requiredMissing']
TPL = ['name', 'title', 'untitled', 'reviewCount', 'via', 'viewSource']

L = {
    'zh': dict(
        nav='美妆', err='单品信息有误，请检查必填项和格式。',
        browse=['{count} 件', '评分最高', '最新', '分类', '子分类', '全部', '没有符合条件的单品。',
                '结构化信息', '类型', '无（普通 Block）', '请先填好带 * 的必填项。'],
        tpl=['美妆单品', '美妆', '未命名单品', '{count} 篇心得', '来自 {site}', '查看原文'],
        fields=['品牌', '名称', '品线', '系列', '分类', '地区', '价格', '币种', '容量', '适合肤质', '成分', '标签', '商品链接'],
        regions=['日系', '韩系', '台系', '欧美', '国货', '其他'],
        skin=['干性', '油性', '混合性', '敏感肌', '中性'],
        hints=['如：基础保养 / 精华', '用逗号分隔', '用逗号分隔，如：烟酰胺, 玻尿酸'],
    ),
    'zh-TW': dict(
        nav='美妝', err='單品資訊有誤，請檢查必填項目與格式。',
        browse=['{count} 件', '評分最高', '最新', '分類', '子分類', '全部', '沒有符合條件的單品。',
                '結構化資訊', '類型', '無（一般 Block）', '請先填好標 * 的必填項目。'],
        tpl=['美妝單品', '美妝', '未命名單品', '{count} 篇心得', '來自 {site}', '查看原文'],
        fields=['品牌', '名稱', '品線', '系列', '分類', '地區', '價格', '幣別', '容量', '適合膚質', '成分', '標籤', '商品連結'],
        regions=['日系', '韓系', '台系', '歐美', '中國品牌', '其他'],
        skin=['乾性', '油性', '混合性', '敏感肌', '中性'],
        hints=['如：基礎保養 / 精華', '以逗號分隔', '以逗號分隔，如：菸鹼醯胺, 玻尿酸'],
    ),
    'en': dict(
        nav='Beauty', err='Product details are invalid. Check the required fields and formats.',
        browse=['{count, plural, one {# item} other {# items}}', 'Top rated', 'Newest', 'Category', 'Subcategories', 'All',
                'No products match these filters.', 'Structured details', 'Type', 'None (plain Block)',
                'Fill in the required fields marked *.'],
        tpl=['Beauty product', 'Beauty', 'Untitled product', '{count, plural, one {# review} other {# reviews}}', 'via {site}', 'View source'],
        fields=['Brand', 'Name', 'Line', 'Series', 'Category', 'Region', 'Price', 'Currency', 'Size', 'Skin types', 'Ingredients', 'Tags', 'Product link'],
        regions=['Japanese', 'Korean', 'Taiwanese', 'Western', 'Chinese', 'Other'],
        skin=['Dry', 'Oily', 'Combination', 'Sensitive', 'Normal'],
        hints=['e.g. Skincare / Serum', 'Comma-separated', 'Comma-separated, e.g. niacinamide, hyaluronic acid'],
    ),
    'ja': dict(
        nav='コスメ', err='商品情報に誤りがあります。必須項目と形式を確認してください。',
        browse=['{count} 件', '評価が高い順', '新着順', 'カテゴリ', 'サブカテゴリ', 'すべて', '条件に合う商品はありません。',
                '構造化情報', '種類', 'なし（通常の Block）', '* の付いた必須項目を入力してください。'],
        tpl=['コスメ商品', 'コスメ', '名称未設定の商品', 'クチコミ {count} 件', '{site} より', '元のページを見る'],
        fields=['ブランド', '商品名', 'ライン', 'シリーズ', 'カテゴリ', '地域', '価格', '通貨', '容量', '肌質', '成分', 'タグ', '商品リンク'],
        regions=['日本', '韓国', '台湾', '欧米', '中国', 'その他'],
        skin=['乾燥肌', '脂性肌', '混合肌', '敏感肌', '普通肌'],
        hints=['例：基礎スキンケア / 美容液', 'カンマ区切り', 'カンマ区切り（例：ナイアシンアミド, ヒアルロン酸）'],
    ),
    'ko': dict(
        nav='뷰티', err='제품 정보가 올바르지 않습니다. 필수 항목과 형식을 확인하세요.',
        browse=['{count}개', '평점 높은 순', '최신순', '카테고리', '하위 카테고리', '전체', '조건에 맞는 제품이 없습니다.',
                '구조화 정보', '유형', '없음 (일반 Block)', '* 표시된 필수 항목을 입력하세요.'],
        tpl=['뷰티 제품', '뷰티', '이름 없는 제품', '리뷰 {count}개', '{site} 출처', '원문 보기'],
        fields=['브랜드', '제품명', '라인', '시리즈', '카테고리', '지역', '가격', '통화', '용량', '피부 타입', '성분', '태그', '제품 링크'],
        regions=['일본', '한국', '대만', '서양', '중국', '기타'],
        skin=['건성', '지성', '복합성', '민감성', '중성'],
        hints=['예: 기초 스킨케어 / 세럼', '쉼표로 구분', '쉼표로 구분 (예: 나이아신아마이드, 히알루론산)'],
    ),
    'de': dict(
        nav='Beauty', err='Die Produktangaben sind ungültig. Prüfe Pflichtfelder und Formate.',
        browse=['{count, plural, one {# Produkt} other {# Produkte}}', 'Bestbewertet', 'Neueste', 'Kategorie', 'Unterkategorien', 'Alle',
                'Keine passenden Produkte.', 'Strukturierte Angaben', 'Typ', 'Keine (normaler Block)',
                'Bitte die mit * markierten Pflichtfelder ausfüllen.'],
        tpl=['Beauty-Produkt', 'Beauty', 'Unbenanntes Produkt', '{count, plural, one {# Bewertung} other {# Bewertungen}}', 'via {site}', 'Quelle ansehen'],
        fields=['Marke', 'Name', 'Linie', 'Serie', 'Kategorie', 'Region', 'Preis', 'Währung', 'Inhalt', 'Hauttypen', 'Inhaltsstoffe', 'Tags', 'Produktlink'],
        regions=['Japanisch', 'Koreanisch', 'Taiwanesisch', 'Westlich', 'Chinesisch', 'Sonstige'],
        skin=['Trocken', 'Fettig', 'Mischhaut', 'Empfindlich', 'Normal'],
        hints=['z. B. Pflege / Serum', 'Durch Kommas getrennt', 'Durch Kommas getrennt, z. B. Niacinamid, Hyaluronsäure'],
    ),
    'fr': dict(
        nav='Beauté', err='Les informations produit sont invalides. Vérifiez les champs obligatoires et les formats.',
        browse=['{count, plural, one {# produit} other {# produits}}', 'Mieux notés', 'Plus récents', 'Catégorie', 'Sous-catégories', 'Tout',
                'Aucun produit ne correspond.', 'Informations structurées', 'Type', 'Aucun (Block simple)',
                'Remplissez les champs obligatoires marqués *.'],
        tpl=['Produit de beauté', 'Beauté', 'Produit sans nom', '{count, plural, one {# avis} other {# avis}}', 'via {site}', 'Voir la source'],
        fields=['Marque', 'Nom', 'Gamme', 'Série', 'Catégorie', 'Origine', 'Prix', 'Devise', 'Contenance', 'Types de peau', 'Ingrédients', 'Tags', 'Lien produit'],
        regions=['Japonais', 'Coréen', 'Taïwanais', 'Occidental', 'Chinois', 'Autre'],
        skin=['Sèche', 'Grasse', 'Mixte', 'Sensible', 'Normale'],
        hints=['ex. Soin / Sérum', 'Séparés par des virgules', 'Séparés par des virgules, ex. niacinamide, acide hyaluronique'],
    ),
    'es': dict(
        nav='Belleza', err='Los datos del producto no son válidos. Revisa los campos obligatorios y el formato.',
        browse=['{count, plural, one {# producto} other {# productos}}', 'Mejor valorados', 'Más recientes', 'Categoría', 'Subcategorías', 'Todo',
                'Ningún producto coincide.', 'Información estructurada', 'Tipo', 'Ninguno (Block normal)',
                'Completa los campos obligatorios marcados con *.'],
        tpl=['Producto de belleza', 'Belleza', 'Producto sin nombre', '{count, plural, one {# reseña} other {# reseñas}}', 'vía {site}', 'Ver la fuente'],
        fields=['Marca', 'Nombre', 'Línea', 'Serie', 'Categoría', 'Origen', 'Precio', 'Moneda', 'Contenido', 'Tipos de piel', 'Ingredientes', 'Etiquetas', 'Enlace del producto'],
        regions=['Japonés', 'Coreano', 'Taiwanés', 'Occidental', 'Chino', 'Otro'],
        skin=['Seca', 'Grasa', 'Mixta', 'Sensible', 'Normal'],
        hints=['p. ej. Cuidado / Sérum', 'Separados por comas', 'Separados por comas, p. ej. niacinamida, ácido hialurónico'],
    ),
    'pt': dict(
        nav='Beleza', err='Os dados do produto são inválidos. Verifique os campos obrigatórios e o formato.',
        browse=['{count, plural, one {# produto} other {# produtos}}', 'Mais bem avaliados', 'Mais recentes', 'Categoria', 'Subcategorias', 'Todos',
                'Nenhum produto corresponde.', 'Informações estruturadas', 'Tipo', 'Nenhum (Block comum)',
                'Preencha os campos obrigatórios marcados com *.'],
        tpl=['Produto de beleza', 'Beleza', 'Produto sem nome', '{count, plural, one {# avaliação} other {# avaliações}}', 'via {site}', 'Ver a fonte'],
        fields=['Marca', 'Nome', 'Linha', 'Série', 'Categoria', 'Origem', 'Preço', 'Moeda', 'Volume', 'Tipos de pele', 'Ingredientes', 'Tags', 'Link do produto'],
        regions=['Japonês', 'Coreano', 'Taiwanês', 'Ocidental', 'Chinês', 'Outro'],
        skin=['Seca', 'Oleosa', 'Mista', 'Sensível', 'Normal'],
        hints=['ex.: Cuidados / Sérum', 'Separados por vírgulas', 'Separados por vírgulas, ex.: niacinamida, ácido hialurônico'],
    ),
    'it': dict(
        nav='Beauty', err='I dati del prodotto non sono validi. Controlla i campi obbligatori e il formato.',
        browse=['{count, plural, one {# prodotto} other {# prodotti}}', 'Più votati', 'Più recenti', 'Categoria', 'Sottocategorie', 'Tutti',
                'Nessun prodotto corrisponde.', 'Informazioni strutturate', 'Tipo', 'Nessuno (Block normale)',
                'Compila i campi obbligatori contrassegnati da *.'],
        tpl=['Prodotto beauty', 'Beauty', 'Prodotto senza nome', '{count, plural, one {# recensione} other {# recensioni}}', 'via {site}', 'Vedi la fonte'],
        fields=['Marca', 'Nome', 'Linea', 'Serie', 'Categoria', 'Origine', 'Prezzo', 'Valuta', 'Formato', 'Tipi di pelle', 'Ingredienti', 'Tag', 'Link al prodotto'],
        regions=['Giapponese', 'Coreano', 'Taiwanese', 'Occidentale', 'Cinese', 'Altro'],
        skin=['Secca', 'Grassa', 'Mista', 'Sensibile', 'Normale'],
        hints=['es. Cura della pelle / Siero', 'Separati da virgole', 'Separati da virgole, es. niacinamide, acido ialuronico'],
    ),
    'ru': dict(
        nav='Красота', err='Данные товара некорректны. Проверьте обязательные поля и формат.',
        browse=['{count, plural, one {# товар} few {# товара} many {# товаров} other {# товара}}', 'Лучшие по оценке', 'Новые', 'Категория',
                'Подкатегории', 'Все', 'Подходящих товаров нет.', 'Структурированные данные', 'Тип', 'Нет (обычный Block)',
                'Заполните обязательные поля, отмеченные *.'],
        tpl=['Косметический товар', 'Красота', 'Товар без названия',
             '{count, plural, one {# отзыв} few {# отзыва} many {# отзывов} other {# отзыва}}', 'с {site}', 'Открыть источник'],
        fields=['Бренд', 'Название', 'Линейка', 'Серия', 'Категория', 'Регион', 'Цена', 'Валюта', 'Объём', 'Типы кожи', 'Состав', 'Теги', 'Ссылка на товар'],
        regions=['Японская', 'Корейская', 'Тайваньская', 'Западная', 'Китайская', 'Другое'],
        skin=['Сухая', 'Жирная', 'Комбинированная', 'Чувствительная', 'Нормальная'],
        hints=['напр. Уход / Сыворотка', 'Через запятую', 'Через запятую, напр. ниацинамид, гиалуроновая кислота'],
    ),
}

for loc, v in L.items():
    for k, n in [('browse', len(BROWSE)), ('tpl', len(TPL)), ('fields', len(FIELDS)), ('regions', len(REGIONS)),
                 ('skin', len(SKIN)), ('hints', len(HINTS))]:
        assert len(v[k]) == n, (loc, k)
    p = ROOT / f'{loc}.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    d['Nav'].setdefault('beauty', v['nav'])
    d['Errors'].setdefault('templateInvalid', v['err'])
    b = d.setdefault('Browse', {})
    for k, s in zip(BROWSE, v['browse']):
        b.setdefault(k, s)
    tpl = d.setdefault('Template', {}).setdefault('beauty', {})
    for k, s in zip(TPL, v['tpl']):
        tpl.setdefault(k, s)
    f = tpl.setdefault('fields', {})
    for k, s in zip(FIELDS, v['fields']):
        f.setdefault(k, s)
    o = tpl.setdefault('options', {})
    reg = o.setdefault('region', {})
    for k, s in zip(REGIONS, v['regions']):
        reg.setdefault(k, s)
    sk = o.setdefault('skinTypes', {})
    for k, s in zip(SKIN, v['skin']):
        sk.setdefault(k, s)
    h = tpl.setdefault('hints', {})
    for k, s in zip(HINTS, v['hints']):
        h.setdefault(k, s)
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(loc, 'ok')
