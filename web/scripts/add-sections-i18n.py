"""一次性脚本：板块（美妆 / 美食 / 旅游）与菜谱、地点模板的 11 种语言文案。已存在的键会被覆盖为下面的值。"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'messages'

SEC_KEYS = ['name', 'tagline', 'heroLine1', 'heroLine2', 'subtitle', 'browseCta', 'writeCta', 'writeNoteCta',
            'featured', 'notes', 'emptyFeatured', 'emptyNotes']
RECIPE_FIELDS = ['dishName', 'categoryPath', 'cuisine', 'servings', 'prepMinutes', 'cookMinutes', 'difficulty',
                 'photoTips', 'ingredients', 'tools', 'tags']
CUISINE = ['chinese', 'japanese', 'korean', 'western', 'southeast_asian', 'other']
DIFF = ['easy', 'medium', 'hard']
TRAVEL_FIELDS = ['placeName', 'categoryPath', 'placeType', 'address', 'openingHours', 'ticketPrice', 'transport',
                 'bestSeason', 'mapUrl', 'tags']
PLACE = ['sight', 'food', 'hotel', 'shop', 'transport', 'other']

L = {}

L['zh'] = dict(
    nav=('美食', '旅游'), portal=('生活里的事，先问用过的人', '美妆、美食、旅游：每一件东西、每一道菜、每一个地方，都有人替你试过、写下来。', '板块'),
    allItems='全部', pick='板块', categories='分类', all='全部', seeAll='查看全部 {count, number} 件', count='{count, number} 条',
    beauty=['美妆', '单品评分、成分和真实心得', '买之前，', '先看看用过的人怎么说', '{count, number} 件单品的评分、成分和真实心得，由社区一起维护。',
            '逛美妆', '补充一件单品', '写美妆心得', '评分最高', '大家的心得', '还没有单品。', '还没有人分享美妆心得，来写第一篇吧。'],
    food=['美食', '菜谱、做法和吃过的店', '今天吃什么，', '看看大家怎么做、在哪吃', '{count, number} 份菜谱，写清食材、用量和步骤，人人都能补充修订。',
          '看菜谱', '写一份菜谱', '写美食心得', '最新菜谱', '大家的心得', '还没有菜谱。写下你最拿手的一道菜，告诉大家食材和步骤。', '还没有人分享美食心得，来写第一篇吧。'],
    travel=['旅游', '景点、住宿和路线', '出发之前，', '先听去过的人怎么说', '{count, number} 个地点，开放时间、门票、交通写在一起，去过的人随时更新。',
            '看地点', '添加一个地点', '写旅行心得', '最新地点', '大家的心得', '还没有地点。添加一个你去过的地方，写下开放时间、门票和怎么去。', '还没有人分享旅行心得，来写第一篇吧。'],
    recipe=('菜谱', '美食', '查看链接',
            ['菜名', '分类', '菜系', '份量（人）', '准备（分钟）', '烹饪（分钟）', '难度', '小贴士', '食材与用量', '厨具', '标签'],
            ['中式', '日式', '韩式', '西式', '东南亚', '其他'], ['简单', '中等', '较难'],
            ['如：家常菜 / 下饭菜', '每行一样，如：鸡蛋 3 个，用逗号分隔', '用逗号分隔，如：平底锅, 电饭煲', '用逗号分隔']),
    travel_t=('地点', '旅游', '查看链接',
              ['地点名', '地区', '类型', '地址', '开放时间', '门票', '交通', '最佳季节', '地图链接', '标签'],
              ['景点', '美食', '住宿', '购物', '交通', '其他'],
              ['如：日本 / 京都 / 东山', '用逗号分隔']),
)
L['zh-TW'] = dict(
    nav=('美食', '旅遊'), portal=('生活裡的事，先問用過的人', '美妝、美食、旅遊：每一件東西、每一道菜、每一個地方，都有人替你試過、寫下來。', '板塊'),
    allItems='全部', pick='板塊', categories='分類', all='全部', seeAll='查看全部 {count, number} 件', count='{count, number} 則',
    beauty=['美妝', '單品評分、成分和真實心得', '買之前，', '先看看用過的人怎麼說', '{count, number} 件單品的評分、成分和真實心得，由社群一起維護。',
            '逛美妝', '補充一件單品', '寫美妝心得', '評分最高', '大家的心得', '還沒有單品。', '還沒有人分享美妝心得，來寫第一篇吧。'],
    food=['美食', '食譜、做法和吃過的店', '今天吃什麼，', '看看大家怎麼做、在哪吃', '{count, number} 份食譜，寫清食材、用量和步驟，人人都能補充修訂。',
          '看食譜', '寫一份食譜', '寫美食心得', '最新食譜', '大家的心得', '還沒有食譜。寫下你最拿手的一道菜，告訴大家食材和步驟。', '還沒有人分享美食心得，來寫第一篇吧。'],
    travel=['旅遊', '景點、住宿和路線', '出發之前，', '先聽去過的人怎麼說', '{count, number} 個地點，開放時間、門票、交通寫在一起，去過的人隨時更新。',
            '看地點', '新增一個地點', '寫旅行心得', '最新地點', '大家的心得', '還沒有地點。新增一個你去過的地方，寫下開放時間、門票和怎麼去。', '還沒有人分享旅行心得，來寫第一篇吧。'],
    recipe=('食譜', '美食', '查看連結',
            ['菜名', '分類', '菜系', '份量（人）', '準備（分鐘）', '烹調（分鐘）', '難度', '小提醒', '食材與用量', '廚具', '標籤'],
            ['中式', '日式', '韓式', '西式', '東南亞', '其他'], ['簡單', '中等', '較難'],
            ['如：家常菜 / 下飯菜', '每樣一項，如：雞蛋 3 顆，以逗號分隔', '以逗號分隔，如：平底鍋, 電鍋', '以逗號分隔']),
    travel_t=('地點', '旅遊', '查看連結',
              ['地點名稱', '地區', '類型', '地址', '開放時間', '門票', '交通', '最佳季節', '地圖連結', '標籤'],
              ['景點', '美食', '住宿', '購物', '交通', '其他'],
              ['如：日本 / 京都 / 東山', '以逗號分隔']),
)
L['en'] = dict(
    nav=('Food', 'Travel'), portal=('Ask people who have tried it', 'Beauty, food and travel: products, dishes and places, tried and written up by people like you.', 'Boards'),
    allItems='All', pick='Board', categories='Categories', all='All', seeAll='See all {count, number}', count='{count, number} entries',
    beauty=['Beauty', 'Ratings, ingredients and honest notes', 'Before you buy,', 'hear from people who used it', 'Ratings, ingredients and honest notes for {count, number} products, kept up by the community.',
            'Browse beauty', 'Add a product', 'Write a beauty note', 'Top rated', 'Notes from people', 'No products yet.', 'No beauty notes yet. Write the first one.'],
    food=['Food', 'Recipes, methods and places to eat', 'What to eat today?', 'See how others cook it, and where', '{count, number} recipes with ingredients, amounts and steps that anyone can improve.',
          'Browse recipes', 'Write a recipe', 'Write a food note', 'New recipes', 'Notes from people', 'No recipes yet. Share the dish you make best, with its ingredients and steps.', 'No food notes yet. Write the first one.'],
    travel=['Travel', 'Sights, stays and routes', 'Before you go,', 'hear from people who have been', '{count, number} places with hours, tickets and getting there in one spot, updated by visitors.',
            'Browse places', 'Add a place', 'Write a travel note', 'New places', 'Notes from people', 'No places yet. Add one you have visited, with hours, tickets and how to get there.', 'No travel notes yet. Write the first one.'],
    recipe=('Recipe', 'Food', 'Open link',
            ['Dish', 'Category', 'Cuisine', 'Servings', 'Prep (min)', 'Cook (min)', 'Difficulty', 'Tips', 'Ingredients', 'Tools', 'Tags'],
            ['Chinese', 'Japanese', 'Korean', 'Western', 'Southeast Asian', 'Other'], ['Easy', 'Medium', 'Hard'],
            ['e.g. Home cooking / Quick dinners', 'One per item, e.g. 3 eggs; comma-separated', 'Comma-separated, e.g. frying pan, rice cooker', 'Comma-separated']),
    travel_t=('Place', 'Travel', 'Open link',
              ['Place', 'Area', 'Type', 'Address', 'Opening hours', 'Tickets', 'Getting there', 'Best season', 'Map link', 'Tags'],
              ['Sight', 'Food', 'Stay', 'Shopping', 'Transport', 'Other'],
              ['e.g. Japan / Kyoto / Higashiyama', 'Comma-separated']),
)
L['ja'] = dict(
    nav=('グルメ', '旅行'), portal=('暮らしのことは、使った人に聞こう', 'コスメ、グルメ、旅行。モノも料理も場所も、誰かが試して書き残しています。', 'ボード'),
    allItems='すべて', pick='ボード', categories='カテゴリ', all='すべて', seeAll='{count, number} 件をすべて見る', count='{count, number} 件',
    beauty=['コスメ', '評価・成分・クチコミ', '買う前に、', '使った人の声を', '{count, number} 件の商品の評価・成分・クチコミを、みんなで更新しています。',
            'コスメを見る', '商品を追加', 'コスメの感想を書く', '評価が高い順', 'みんなの感想', 'まだ商品がありません。', 'コスメの感想はまだありません。最初の一件を書きましょう。'],
    food=['グルメ', 'レシピ・作り方・お店', '今日は何を食べよう、', 'みんなの作り方とお店', '材料・分量・手順がわかる {count, number} 件のレシピ。誰でも追記できます。',
          'レシピを見る', 'レシピを書く', 'グルメの感想を書く', '新着レシピ', 'みんなの感想', 'まだレシピがありません。得意な一品を、材料と手順と一緒に書いてみましょう。', 'グルメの感想はまだありません。最初の一件を書きましょう。'],
    travel=['旅行', '観光地・宿・ルート', '出かける前に、', '行った人の声を', '営業時間・料金・行き方をまとめた {count, number} か所。行った人が随時更新します。',
            '場所を見る', '場所を追加', '旅行の感想を書く', '新着の場所', 'みんなの感想', 'まだ場所がありません。行ったことのある場所を、営業時間や行き方と一緒に追加しましょう。', '旅行の感想はまだありません。最初の一件を書きましょう。'],
    recipe=('レシピ', 'グルメ', 'リンクを開く',
            ['料理名', 'カテゴリ', '料理のジャンル', '人数', '下準備（分）', '調理（分）', '難易度', 'コツ', '材料と分量', '調理器具', 'タグ'],
            ['中華', '和食', '韓国料理', '洋食', '東南アジア', 'その他'], ['かんたん', 'ふつう', 'むずかしい'],
            ['例：家庭料理 / ごはんのおかず', '1 品ずつ、例：卵 3 個（カンマ区切り）', 'カンマ区切り、例：フライパン, 炊飯器', 'カンマ区切り']),
    travel_t=('場所', '旅行', 'リンクを開く',
              ['場所名', 'エリア', '種類', '住所', '営業時間', '料金', '行き方', 'ベストシーズン', '地図リンク', 'タグ'],
              ['観光地', 'グルメ', '宿泊', 'ショッピング', '交通', 'その他'],
              ['例：日本 / 京都 / 東山', 'カンマ区切り']),
)
L['ko'] = dict(
    nav=('푸드', '여행'), portal=('생활의 모든 것, 써 본 사람에게 먼저', '뷰티, 푸드, 여행. 물건도 요리도 장소도 누군가 먼저 해 보고 적어 두었습니다.', '보드'),
    allItems='전체', pick='보드', categories='카테고리', all='전체', seeAll='{count, number}개 모두 보기', count='{count, number}개',
    beauty=['뷰티', '평점, 성분, 솔직한 후기', '사기 전에,', '써 본 사람의 이야기부터', '{count, number}개 제품의 평점, 성분, 솔직한 후기를 커뮤니티가 함께 관리합니다.',
            '뷰티 둘러보기', '제품 추가', '뷰티 후기 쓰기', '평점 높은 순', '모두의 후기', '아직 제품이 없습니다.', '아직 뷰티 후기가 없습니다. 첫 후기를 써 보세요.'],
    food=['푸드', '레시피, 만드는 법, 맛집', '오늘 뭐 먹지,', '다들 어떻게 만들고 어디서 먹는지', '재료, 분량, 순서가 담긴 레시피 {count, number}개. 누구나 보완할 수 있습니다.',
          '레시피 보기', '레시피 쓰기', '푸드 후기 쓰기', '새 레시피', '모두의 후기', '아직 레시피가 없습니다. 가장 자신 있는 요리를 재료와 순서와 함께 적어 보세요.', '아직 푸드 후기가 없습니다. 첫 후기를 써 보세요.'],
    travel=['여행', '명소, 숙소, 코스', '떠나기 전에,', '다녀온 사람의 이야기부터', '운영 시간, 입장료, 가는 법을 한곳에 모은 장소 {count, number}곳. 다녀온 사람이 계속 업데이트합니다.',
            '장소 보기', '장소 추가', '여행 후기 쓰기', '새 장소', '모두의 후기', '아직 장소가 없습니다. 다녀온 곳을 운영 시간, 입장료, 가는 법과 함께 추가해 보세요.', '아직 여행 후기가 없습니다. 첫 후기를 써 보세요.'],
    recipe=('레시피', '푸드', '링크 열기',
            ['요리 이름', '카테고리', '요리 종류', '인분', '준비(분)', '조리(분)', '난이도', '팁', '재료와 분량', '조리 도구', '태그'],
            ['중식', '일식', '한식', '양식', '동남아', '기타'], ['쉬움', '보통', '어려움'],
            ['예: 집밥 / 밥도둑', '항목마다, 예: 달걀 3개 (쉼표로 구분)', '쉼표로 구분, 예: 프라이팬, 밥솥', '쉼표로 구분']),
    travel_t=('장소', '여행', '링크 열기',
              ['장소 이름', '지역', '유형', '주소', '운영 시간', '입장료', '가는 법', '추천 시기', '지도 링크', '태그'],
              ['명소', '맛집', '숙소', '쇼핑', '교통', '기타'],
              ['예: 일본 / 교토 / 히가시야마', '쉼표로 구분']),
)


def western(nav, portal, misc, beauty, food, travel, recipe, travel_t):
    return dict(nav=nav, portal=portal, allItems=misc[0], pick=misc[1], categories=misc[2], all=misc[3], seeAll=misc[4], count=misc[5],
                beauty=beauty, food=food, travel=travel, recipe=recipe, travel_t=travel_t)


L['de'] = western(
    ('Essen', 'Reisen'), ('Frag die, die es probiert haben', 'Beauty, Essen und Reisen: Produkte, Gerichte und Orte, ausprobiert und aufgeschrieben von Leuten wie dir.', 'Bereiche'),
    ['Alle', 'Bereich', 'Kategorien', 'Alle', 'Alle {count, number} ansehen', '{count, number} Einträge'],
    ['Beauty', 'Bewertungen, Inhaltsstoffe, ehrliche Notizen', 'Vor dem Kauf:', 'Was sagen andere, die es benutzt haben?', 'Bewertungen, Inhaltsstoffe und ehrliche Notizen zu {count, number} Produkten, gepflegt von der Community.',
     'Beauty entdecken', 'Produkt hinzufügen', 'Beauty-Notiz schreiben', 'Bestbewertet', 'Notizen der Community', 'Noch keine Produkte.', 'Noch keine Beauty-Notizen. Schreib die erste.'],
    ['Essen', 'Rezepte, Zubereitung, Lokale', 'Was gibt’s heute?', 'So kochen es andere – und hier essen sie', '{count, number} Rezepte mit Zutaten, Mengen und Schritten, die jeder verbessern kann.',
     'Rezepte ansehen', 'Rezept schreiben', 'Essens-Notiz schreiben', 'Neue Rezepte', 'Notizen der Community', 'Noch keine Rezepte. Teile dein bestes Gericht mit Zutaten und Schritten.', 'Noch keine Essens-Notizen. Schreib die erste.'],
    ['Reisen', 'Sehenswertes, Unterkünfte, Routen', 'Vor der Reise:', 'Was sagen andere, die dort waren?', '{count, number} Orte mit Öffnungszeiten, Eintritt und Anreise an einem Ort, aktualisiert von Besuchern.',
     'Orte ansehen', 'Ort hinzufügen', 'Reise-Notiz schreiben', 'Neue Orte', 'Notizen der Community', 'Noch keine Orte. Füge einen hinzu, an dem du warst – mit Öffnungszeiten, Eintritt und Anreise.', 'Noch keine Reise-Notizen. Schreib die erste.'],
    ('Rezept', 'Essen', 'Link öffnen',
     ['Gericht', 'Kategorie', 'Küche', 'Portionen', 'Vorbereitung (Min.)', 'Kochzeit (Min.)', 'Schwierigkeit', 'Tipps', 'Zutaten', 'Küchengeräte', 'Tags'],
     ['Chinesisch', 'Japanisch', 'Koreanisch', 'Westlich', 'Südostasiatisch', 'Andere'], ['Einfach', 'Mittel', 'Schwer'],
     ['z. B. Hausmannskost / Schnell', 'Je Zutat, z. B. 3 Eier; durch Kommas getrennt', 'Durch Kommas getrennt, z. B. Pfanne, Reiskocher', 'Durch Kommas getrennt']),
    ('Ort', 'Reisen', 'Link öffnen',
     ['Ort', 'Gegend', 'Art', 'Adresse', 'Öffnungszeiten', 'Eintritt', 'Anreise', 'Beste Reisezeit', 'Kartenlink', 'Tags'],
     ['Sehenswürdigkeit', 'Essen', 'Unterkunft', 'Einkaufen', 'Verkehr', 'Andere'],
     ['z. B. Japan / Kyoto / Higashiyama', 'Durch Kommas getrennt']),
)
L['fr'] = western(
    ('Cuisine', 'Voyage'), ('Demandez à ceux qui ont essayé', 'Beauté, cuisine et voyage : produits, plats et lieux, testés et racontés par des gens comme vous.', 'Rubriques'),
    ['Tout', 'Rubrique', 'Catégories', 'Tout', 'Voir les {count, number}', '{count, number} entrées'],
    ['Beauté', 'Notes, ingrédients et avis sincères', 'Avant d’acheter,', 'écoutez ceux qui l’ont utilisé', 'Notes, ingrédients et avis sincères sur {count, number} produits, tenus à jour par la communauté.',
     'Parcourir la beauté', 'Ajouter un produit', 'Écrire un avis beauté', 'Mieux notés', 'Avis de la communauté', 'Pas encore de produits.', 'Pas encore d’avis beauté. Écrivez le premier.'],
    ['Cuisine', 'Recettes, méthodes et adresses', 'On mange quoi aujourd’hui ?', 'Voyez comment les autres cuisinent, et où', '{count, number} recettes avec ingrédients, quantités et étapes, que chacun peut améliorer.',
     'Voir les recettes', 'Écrire une recette', 'Écrire un avis cuisine', 'Nouvelles recettes', 'Avis de la communauté', 'Pas encore de recettes. Partagez votre meilleur plat, avec ingrédients et étapes.', 'Pas encore d’avis cuisine. Écrivez le premier.'],
    ['Voyage', 'Sites, hébergements et itinéraires', 'Avant de partir,', 'écoutez ceux qui y sont allés', '{count, number} lieux avec horaires, tarifs et accès au même endroit, mis à jour par les visiteurs.',
     'Voir les lieux', 'Ajouter un lieu', 'Écrire un avis voyage', 'Nouveaux lieux', 'Avis de la communauté', 'Pas encore de lieux. Ajoutez-en un que vous avez visité, avec horaires, tarifs et accès.', 'Pas encore d’avis voyage. Écrivez le premier.'],
    ('Recette', 'Cuisine', 'Ouvrir le lien',
     ['Plat', 'Catégorie', 'Cuisine', 'Portions', 'Préparation (min)', 'Cuisson (min)', 'Difficulté', 'Astuces', 'Ingrédients', 'Ustensiles', 'Tags'],
     ['Chinoise', 'Japonaise', 'Coréenne', 'Occidentale', 'Asie du Sud-Est', 'Autre'], ['Facile', 'Moyen', 'Difficile'],
     ['ex. Cuisine maison / Rapide', 'Un par ligne, ex. 3 œufs ; séparés par des virgules', 'Séparés par des virgules, ex. poêle, cuiseur à riz', 'Séparés par des virgules']),
    ('Lieu', 'Voyage', 'Ouvrir le lien',
     ['Lieu', 'Zone', 'Type', 'Adresse', 'Horaires', 'Tarifs', 'Accès', 'Meilleure saison', 'Lien carte', 'Tags'],
     ['Site', 'Restauration', 'Hébergement', 'Shopping', 'Transport', 'Autre'],
     ['ex. Japon / Kyoto / Higashiyama', 'Séparés par des virgules']),
)
L['es'] = western(
    ('Comida', 'Viajes'), ('Pregunta a quien ya lo probó', 'Belleza, comida y viajes: productos, platos y lugares probados y contados por gente como tú.', 'Secciones'),
    ['Todo', 'Sección', 'Categorías', 'Todo', 'Ver los {count, number}', '{count, number} entradas'],
    ['Belleza', 'Valoraciones, ingredientes y opiniones', 'Antes de comprar,', 'escucha a quien ya lo usó', 'Valoraciones, ingredientes y opiniones sinceras de {count, number} productos, mantenidas por la comunidad.',
     'Ver belleza', 'Añadir un producto', 'Escribir sobre belleza', 'Mejor valorados', 'Opiniones de la comunidad', 'Aún no hay productos.', 'Aún no hay opiniones de belleza. Escribe la primera.'],
    ['Comida', 'Recetas, cómo se hace y dónde comer', '¿Qué comemos hoy?', 'Mira cómo lo cocinan otros, y dónde', '{count, number} recetas con ingredientes, cantidades y pasos que cualquiera puede mejorar.',
     'Ver recetas', 'Escribir una receta', 'Escribir sobre comida', 'Recetas nuevas', 'Opiniones de la comunidad', 'Aún no hay recetas. Comparte tu mejor plato con ingredientes y pasos.', 'Aún no hay opiniones de comida. Escribe la primera.'],
    ['Viajes', 'Lugares, alojamientos y rutas', 'Antes de salir,', 'escucha a quien ya fue', '{count, number} lugares con horarios, entradas y cómo llegar en un solo sitio, actualizados por visitantes.',
     'Ver lugares', 'Añadir un lugar', 'Escribir sobre un viaje', 'Lugares nuevos', 'Opiniones de la comunidad', 'Aún no hay lugares. Añade uno que hayas visitado, con horarios, entradas y cómo llegar.', 'Aún no hay opiniones de viajes. Escribe la primera.'],
    ('Receta', 'Comida', 'Abrir enlace',
     ['Plato', 'Categoría', 'Cocina', 'Raciones', 'Preparación (min)', 'Cocción (min)', 'Dificultad', 'Consejos', 'Ingredientes', 'Utensilios', 'Etiquetas'],
     ['China', 'Japonesa', 'Coreana', 'Occidental', 'Sudeste asiático', 'Otra'], ['Fácil', 'Media', 'Difícil'],
     ['p. ej. Casera / Rápida', 'Uno por elemento, p. ej. 3 huevos; separados por comas', 'Separados por comas, p. ej. sartén, olla arrocera', 'Separados por comas']),
    ('Lugar', 'Viajes', 'Abrir enlace',
     ['Lugar', 'Zona', 'Tipo', 'Dirección', 'Horario', 'Entradas', 'Cómo llegar', 'Mejor época', 'Enlace al mapa', 'Etiquetas'],
     ['Atracción', 'Comida', 'Alojamiento', 'Compras', 'Transporte', 'Otro'],
     ['p. ej. Japón / Kioto / Higashiyama', 'Separados por comas']),
)
L['pt'] = western(
    ('Comida', 'Viagens'), ('Pergunte a quem já experimentou', 'Beleza, comida e viagens: produtos, pratos e lugares testados e contados por gente como você.', 'Seções'),
    ['Tudo', 'Seção', 'Categorias', 'Tudo', 'Ver todos os {count, number}', '{count, number} itens'],
    ['Beleza', 'Notas, ingredientes e opiniões', 'Antes de comprar,', 'veja o que diz quem já usou', 'Notas, ingredientes e opiniões sinceras de {count, number} produtos, mantidas pela comunidade.',
     'Ver beleza', 'Adicionar um produto', 'Escrever sobre beleza', 'Mais bem avaliados', 'Opiniões da comunidade', 'Ainda não há produtos.', 'Ainda não há opiniões de beleza. Escreva a primeira.'],
    ['Comida', 'Receitas, modo de fazer e onde comer', 'O que comer hoje?', 'Veja como os outros fazem, e onde comem', '{count, number} receitas com ingredientes, quantidades e passos que qualquer pessoa pode melhorar.',
     'Ver receitas', 'Escrever uma receita', 'Escrever sobre comida', 'Receitas novas', 'Opiniões da comunidade', 'Ainda não há receitas. Compartilhe seu melhor prato com ingredientes e passos.', 'Ainda não há opiniões de comida. Escreva a primeira.'],
    ['Viagens', 'Atrações, hospedagem e roteiros', 'Antes de viajar,', 'ouça quem já foi', '{count, number} lugares com horários, ingressos e como chegar num só lugar, atualizados por visitantes.',
     'Ver lugares', 'Adicionar um lugar', 'Escrever sobre viagem', 'Lugares novos', 'Opiniões da comunidade', 'Ainda não há lugares. Adicione um que você visitou, com horários, ingressos e como chegar.', 'Ainda não há opiniões de viagem. Escreva a primeira.'],
    ('Receita', 'Comida', 'Abrir link',
     ['Prato', 'Categoria', 'Culinária', 'Porções', 'Preparo (min)', 'Cozimento (min)', 'Dificuldade', 'Dicas', 'Ingredientes', 'Utensílios', 'Tags'],
     ['Chinesa', 'Japonesa', 'Coreana', 'Ocidental', 'Sudeste Asiático', 'Outra'], ['Fácil', 'Média', 'Difícil'],
     ['ex.: Caseira / Rápida', 'Um por item, ex.: 3 ovos; separados por vírgulas', 'Separados por vírgulas, ex.: frigideira, panela de arroz', 'Separados por vírgulas']),
    ('Lugar', 'Viagens', 'Abrir link',
     ['Lugar', 'Região', 'Tipo', 'Endereço', 'Horário', 'Ingressos', 'Como chegar', 'Melhor época', 'Link do mapa', 'Tags'],
     ['Atração', 'Comida', 'Hospedagem', 'Compras', 'Transporte', 'Outro'],
     ['ex.: Japão / Quioto / Higashiyama', 'Separados por vírgulas']),
)
L['it'] = western(
    ('Cucina', 'Viaggi'), ('Chiedi a chi ha già provato', 'Beauty, cucina e viaggi: prodotti, piatti e luoghi provati e raccontati da persone come te.', 'Sezioni'),
    ['Tutti', 'Sezione', 'Categorie', 'Tutti', 'Vedi tutti i {count, number}', '{count, number} voci'],
    ['Beauty', 'Voti, ingredienti e opinioni', 'Prima di comprare,', 'senti chi l’ha già usato', 'Voti, ingredienti e note sincere su {count, number} prodotti, curati dalla community.',
     'Scopri il beauty', 'Aggiungi un prodotto', 'Scrivi sul beauty', 'Più votati', 'Note della community', 'Ancora nessun prodotto.', 'Ancora nessuna nota beauty. Scrivi la prima.'],
    ['Cucina', 'Ricette, procedimenti e locali', 'Cosa mangiamo oggi?', 'Guarda come cucinano gli altri, e dove', '{count, number} ricette con ingredienti, dosi e passaggi che chiunque può migliorare.',
     'Vedi le ricette', 'Scrivi una ricetta', 'Scrivi sulla cucina', 'Nuove ricette', 'Note della community', 'Ancora nessuna ricetta. Condividi il tuo piatto migliore con ingredienti e passaggi.', 'Ancora nessuna nota di cucina. Scrivi la prima.'],
    ['Viaggi', 'Luoghi, alloggi e itinerari', 'Prima di partire,', 'senti chi ci è stato', '{count, number} luoghi con orari, biglietti e come arrivare in un unico posto, aggiornati dai visitatori.',
     'Vedi i luoghi', 'Aggiungi un luogo', 'Scrivi su un viaggio', 'Nuovi luoghi', 'Note della community', 'Ancora nessun luogo. Aggiungine uno che hai visitato, con orari, biglietti e come arrivare.', 'Ancora nessuna nota di viaggio. Scrivi la prima.'],
    ('Ricetta', 'Cucina', 'Apri link',
     ['Piatto', 'Categoria', 'Cucina', 'Porzioni', 'Preparazione (min)', 'Cottura (min)', 'Difficoltà', 'Consigli', 'Ingredienti', 'Utensili', 'Tag'],
     ['Cinese', 'Giapponese', 'Coreana', 'Occidentale', 'Sud-est asiatico', 'Altro'], ['Facile', 'Media', 'Difficile'],
     ['es. Casalinga / Veloce', 'Uno per voce, es. 3 uova; separati da virgole', 'Separati da virgole, es. padella, cuociriso', 'Separati da virgole']),
    ('Luogo', 'Viaggi', 'Apri link',
     ['Luogo', 'Zona', 'Tipo', 'Indirizzo', 'Orari', 'Biglietti', 'Come arrivare', 'Periodo migliore', 'Link mappa', 'Tag'],
     ['Attrazione', 'Cibo', 'Alloggio', 'Shopping', 'Trasporti', 'Altro'],
     ['es. Giappone / Kyoto / Higashiyama', 'Separati da virgole']),
)
L['ru'] = western(
    ('Еда', 'Путешествия'), ('Спросите тех, кто уже пробовал', 'Красота, еда и путешествия: вещи, блюда и места, которые кто-то уже попробовал и описал.', 'Разделы'),
    ['Все', 'Раздел', 'Категории', 'Все', 'Смотреть все: {count, number}', 'Записей: {count, number}'],
    ['Красота', 'Оценки, состав и честные отзывы', 'Перед покупкой', 'узнайте, что говорят те, кто пользовался', 'Оценки, состав и честные отзывы о {count, number} товарах — их ведёт сообщество.',
     'Смотреть косметику', 'Добавить товар', 'Написать о косметике', 'Лучшие по оценке', 'Отзывы сообщества', 'Товаров пока нет.', 'Отзывов о косметике пока нет. Напишите первый.'],
    ['Еда', 'Рецепты, способы приготовления и места', 'Что сегодня поесть?', 'Как готовят другие и где едят', 'Рецептов: {count, number} — с ингредиентами, количеством и шагами, дополнить может каждый.',
     'Смотреть рецепты', 'Написать рецепт', 'Написать о еде', 'Новые рецепты', 'Отзывы сообщества', 'Рецептов пока нет. Поделитесь своим лучшим блюдом — с ингредиентами и шагами.', 'Отзывов о еде пока нет. Напишите первый.'],
    ['Путешествия', 'Места, жильё и маршруты', 'Перед поездкой', 'послушайте тех, кто там был', 'Мест: {count, number} — часы работы, билеты и как добраться в одном месте, обновляют сами путешественники.',
     'Смотреть места', 'Добавить место', 'Написать о поездке', 'Новые места', 'Отзывы сообщества', 'Мест пока нет. Добавьте место, где вы были, — с часами работы, билетами и дорогой.', 'Отзывов о поездках пока нет. Напишите первый.'],
    ('Рецепт', 'Еда', 'Открыть ссылку',
     ['Блюдо', 'Категория', 'Кухня', 'Порции', 'Подготовка (мин)', 'Готовка (мин)', 'Сложность', 'Советы', 'Ингредиенты', 'Посуда', 'Теги'],
     ['Китайская', 'Японская', 'Корейская', 'Европейская', 'Юго-Восточная Азия', 'Другая'], ['Просто', 'Средне', 'Сложно'],
     ['напр. Домашняя / Быстро', 'По одному, напр. 3 яйца; через запятую', 'Через запятую, напр. сковорода, рисоварка', 'Через запятую']),
    ('Место', 'Путешествия', 'Открыть ссылку',
     ['Место', 'Регион', 'Тип', 'Адрес', 'Часы работы', 'Билеты', 'Как добраться', 'Лучший сезон', 'Ссылка на карту', 'Теги'],
     ['Достопримечательность', 'Еда', 'Жильё', 'Покупки', 'Транспорт', 'Другое'],
     ['напр. Япония / Киото / Хигасияма', 'Через запятую']),
)

for loc, v in L.items():
    p = ROOT / f'{loc}.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    d['Nav']['food'], d['Nav']['travel'] = v['nav']
    h = d.setdefault('Home', {})
    h['portalTitle'], h['portalSubtitle'], h['boards'] = v['portal']
    d['Browse']['allItems'] = v['allItems']
    sec = d.setdefault('Section', {})
    sec.update({'pick': v['pick'], 'categories': v['categories'], 'all': v['all'], 'seeAll': v['seeAll'], 'count': v['count']})
    for key in ['beauty', 'food', 'travel']:
        assert len(v[key]) == len(SEC_KEYS), (loc, key)
        sec[key] = dict(zip(SEC_KEYS, v[key]))
    rn, rt, ro, rf, rc, rd, rh = v['recipe']
    assert len(rf) == len(RECIPE_FIELDS) and len(rc) == len(CUISINE) and len(rd) == len(DIFF) and len(rh) == 4, loc
    d['Template']['recipe'] = {
        'name': rn, 'title': rt, 'openLink': ro,
        'fields': dict(zip(RECIPE_FIELDS, rf)),
        'options': {'cuisine': dict(zip(CUISINE, rc)), 'difficulty': dict(zip(DIFF, rd))},
        'hints': dict(zip(['categoryPath', 'ingredients', 'tools', 'tags'], rh)),
    }
    tn, tt, to, tf, tp, th = v['travel_t']
    assert len(tf) == len(TRAVEL_FIELDS) and len(tp) == len(PLACE) and len(th) == 2, loc
    d['Template']['travel'] = {
        'name': tn, 'title': tt, 'openLink': to,
        'fields': dict(zip(TRAVEL_FIELDS, tf)),
        'options': {'placeType': dict(zip(PLACE, tp))},
        'hints': dict(zip(['categoryPath', 'tags'], th)),
    }
    d['Template']['beauty'].setdefault('openLink', to)
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(loc, 'ok')
