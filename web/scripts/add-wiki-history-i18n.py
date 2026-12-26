"""一次性脚本：为 Wiki 版本历史 / 编辑权限功能补充 11 种语言的文案。幂等（已存在的键不覆盖）。"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'messages'

KEYS = [
    'history', 'historyTitle', 'newChildPage', 'versionLabel',
    'actionCreate', 'actionUpdate', 'actionRevert', 'actionBaseline',
    'revertedFrom', 'unknownEditor', 'noSummary', 'currentVersion',
    'compareWithPrevious', 'firstVersion', 'noChanges',
    'revertToThis', 'reverting', 'revertConfirm', 'backToHistory', 'snapshot',
    'summaryLabel', 'summaryPlaceholder',
    'editPolicyLabel', 'editPolicyMaintainers', 'editPolicyOpen',
    'maintainersLabel', 'maintainersPlaceholder', 'adminSettings', 'openEditBadge',
    'diffTitle', 'diffIntro', 'newerVersions', 'olderVersions',
]
ERR_KEYS = ['wikiConflict', 'wikiNoPermission']

T = {
    'zh': [
        '历史', '「{title}」的修改历史', '+ 新建子页', '第 {version} 版',
        '创建', '编辑', '回滚', '初始版本',
        '回滚自第 {version} 版', '未知', '（无说明）', '当前版本',
        '与上一版对比', '这是第一版，没有可对比的内容。', '内容没有变化。',
        '回滚到这一版', '回滚中…', '再点一次确认回滚', '← 修改历史', '这一版的内容',
        '修改说明', '简单说说改了什么（可选）',
        '谁可以编辑', '仅维护者', '所有登录用户',
        '维护者', '用户名，用逗号分隔', '管理设置', '开放编辑',
        '标题', '引言', '← 更新的版本', '更早的版本 →',
    ],
    'zh-TW': [
        '歷史', '「{title}」的修改歷史', '+ 新增子頁', '第 {version} 版',
        '建立', '編輯', '回復', '初始版本',
        '回復自第 {version} 版', '未知', '（無說明）', '目前版本',
        '與上一版比較', '這是第一版，沒有可比較的內容。', '內容沒有變化。',
        '回復到這一版', '回復中…', '再點一次確認回復', '← 修改歷史', '這一版的內容',
        '修改說明', '簡單說說改了什麼（選填）',
        '誰可以編輯', '僅維護者', '所有登入使用者',
        '維護者', '使用者名稱，以逗號分隔', '管理設定', '開放編輯',
        '標題', '引言', '← 較新的版本', '較早的版本 →',
    ],
    'en': [
        'History', 'Edit history of “{title}”', '+ New subpage', 'v{version}',
        'Created', 'Edited', 'Reverted', 'Initial version',
        'Reverted to v{version}', 'Unknown', '(no summary)', 'Current',
        'Changes from previous version', 'This is the first version; nothing to compare.', 'No content changes.',
        'Revert to this version', 'Reverting…', 'Click again to confirm', '← Edit history', 'Content of this version',
        'Edit summary', 'Briefly describe what you changed (optional)',
        'Who can edit', 'Maintainers only', 'All signed-in users',
        'Maintainers', 'Usernames, comma-separated', 'Admin settings', 'Open editing',
        'Title', 'Intro', '← Newer versions', 'Older versions →',
    ],
    'ja': [
        '履歴', '「{title}」の編集履歴', '+ 子ページを作成', '第 {version} 版',
        '作成', '編集', '差し戻し', '初期版',
        '第 {version} 版に差し戻し', '不明', '（説明なし）', '現在の版',
        '前の版との差分', 'これは最初の版のため、比較対象がありません。', '内容に変更はありません。',
        'この版に差し戻す', '差し戻し中…', 'もう一度クリックで確定', '← 編集履歴', 'この版の内容',
        '編集の要約', '変更内容を簡単に（任意）',
        '編集できる人', 'メンテナーのみ', 'ログイン中の全ユーザー',
        'メンテナー', 'ユーザー名（カンマ区切り）', '管理設定', '誰でも編集可',
        'タイトル', '導入', '← 新しい版', '古い版 →',
    ],
    'ko': [
        '기록', '「{title}」 편집 기록', '+ 하위 페이지 만들기', '{version}판',
        '생성', '편집', '되돌리기', '초기 버전',
        '{version}판으로 되돌림', '알 수 없음', '(설명 없음)', '현재 버전',
        '이전 버전과 비교', '첫 번째 버전이라 비교할 내용이 없습니다.', '내용 변경이 없습니다.',
        '이 버전으로 되돌리기', '되돌리는 중…', '한 번 더 누르면 확정', '← 편집 기록', '이 버전의 내용',
        '편집 요약', '무엇을 바꿨는지 간단히 (선택)',
        '편집 가능한 사람', '관리자만', '로그인한 모든 사용자',
        '관리자', '사용자 이름, 쉼표로 구분', '관리 설정', '누구나 편집',
        '제목', '소개', '← 최신 버전', '이전 버전 →',
    ],
    'de': [
        'Verlauf', 'Bearbeitungsverlauf von „{title}“', '+ Neue Unterseite', 'Version {version}',
        'Erstellt', 'Bearbeitet', 'Zurückgesetzt', 'Ausgangsversion',
        'Auf Version {version} zurückgesetzt', 'Unbekannt', '(keine Zusammenfassung)', 'Aktuell',
        'Änderungen zur vorherigen Version', 'Dies ist die erste Version; nichts zu vergleichen.', 'Keine inhaltlichen Änderungen.',
        'Auf diese Version zurücksetzen', 'Wird zurückgesetzt…', 'Zum Bestätigen erneut klicken', '← Bearbeitungsverlauf', 'Inhalt dieser Version',
        'Zusammenfassung', 'Kurz beschreiben, was du geändert hast (optional)',
        'Wer darf bearbeiten', 'Nur Betreuer', 'Alle angemeldeten Nutzer',
        'Betreuer', 'Benutzernamen, durch Kommas getrennt', 'Admin-Einstellungen', 'Offen bearbeitbar',
        'Titel', 'Einleitung', '← Neuere Versionen', 'Ältere Versionen →',
    ],
    'fr': [
        'Historique', 'Historique des modifications de « {title} »', '+ Nouvelle sous-page', 'Version {version}',
        'Créée', 'Modifiée', 'Rétablie', 'Version initiale',
        'Rétablie à la version {version}', 'Inconnu', '(aucun résumé)', 'Actuelle',
        'Différences avec la version précédente', 'C’est la première version ; rien à comparer.', 'Aucun changement de contenu.',
        'Rétablir cette version', 'Rétablissement…', 'Cliquez à nouveau pour confirmer', '← Historique', 'Contenu de cette version',
        'Résumé de la modification', 'Décrivez brièvement vos changements (facultatif)',
        'Qui peut modifier', 'Responsables uniquement', 'Tous les utilisateurs connectés',
        'Responsables', 'Noms d’utilisateur, séparés par des virgules', 'Paramètres d’administration', 'Modification ouverte',
        'Titre', 'Introduction', '← Versions plus récentes', 'Versions plus anciennes →',
    ],
    'es': [
        'Historial', 'Historial de cambios de «{title}»', '+ Nueva subpágina', 'Versión {version}',
        'Creada', 'Editada', 'Revertida', 'Versión inicial',
        'Revertida a la versión {version}', 'Desconocido', '(sin resumen)', 'Actual',
        'Cambios respecto a la versión anterior', 'Es la primera versión; no hay nada que comparar.', 'Sin cambios de contenido.',
        'Revertir a esta versión', 'Revirtiendo…', 'Haz clic de nuevo para confirmar', '← Historial', 'Contenido de esta versión',
        'Resumen de la edición', 'Describe brevemente qué cambiaste (opcional)',
        'Quién puede editar', 'Solo responsables', 'Todos los usuarios con sesión',
        'Responsables', 'Nombres de usuario, separados por comas', 'Ajustes de administración', 'Edición abierta',
        'Título', 'Introducción', '← Versiones más recientes', 'Versiones anteriores →',
    ],
    'pt': [
        'Histórico', 'Histórico de edições de “{title}”', '+ Nova subpágina', 'Versão {version}',
        'Criada', 'Editada', 'Revertida', 'Versão inicial',
        'Revertida para a versão {version}', 'Desconhecido', '(sem resumo)', 'Atual',
        'Alterações em relação à versão anterior', 'Esta é a primeira versão; nada para comparar.', 'Sem alterações de conteúdo.',
        'Reverter para esta versão', 'Revertendo…', 'Clique de novo para confirmar', '← Histórico', 'Conteúdo desta versão',
        'Resumo da edição', 'Descreva brevemente o que mudou (opcional)',
        'Quem pode editar', 'Só responsáveis', 'Todos os usuários conectados',
        'Responsáveis', 'Nomes de usuário, separados por vírgulas', 'Configurações de administração', 'Edição aberta',
        'Título', 'Introdução', '← Versões mais recentes', 'Versões mais antigas →',
    ],
    'it': [
        'Cronologia', 'Cronologia delle modifiche di «{title}»', '+ Nuova sottopagina', 'Versione {version}',
        'Creata', 'Modificata', 'Ripristinata', 'Versione iniziale',
        'Ripristinata alla versione {version}', 'Sconosciuto', '(nessun riepilogo)', 'Attuale',
        'Differenze dalla versione precedente', 'Questa è la prima versione; niente da confrontare.', 'Nessuna modifica al contenuto.',
        'Ripristina questa versione', 'Ripristino…', 'Clicca di nuovo per confermare', '← Cronologia', 'Contenuto di questa versione',
        'Riepilogo della modifica', 'Descrivi brevemente cosa hai cambiato (facoltativo)',
        'Chi può modificare', 'Solo i responsabili', 'Tutti gli utenti connessi',
        'Responsabili', 'Nomi utente, separati da virgole', 'Impostazioni di amministrazione', 'Modifica aperta',
        'Titolo', 'Introduzione', '← Versioni più recenti', 'Versioni precedenti →',
    ],
    'ru': [
        'История', 'История правок «{title}»', '+ Новая подстраница', 'Версия {version}',
        'Создано', 'Изменено', 'Откат', 'Исходная версия',
        'Откат к версии {version}', 'Неизвестно', '(без описания)', 'Текущая',
        'Изменения относительно предыдущей версии', 'Это первая версия, сравнивать не с чем.', 'Содержимое не менялось.',
        'Откатить к этой версии', 'Откат…', 'Нажмите ещё раз для подтверждения', '← История правок', 'Содержимое этой версии',
        'Описание правки', 'Коротко опишите, что изменили (необязательно)',
        'Кто может редактировать', 'Только кураторы', 'Все вошедшие пользователи',
        'Кураторы', 'Имена пользователей через запятую', 'Настройки администратора', 'Открытое редактирование',
        'Заголовок', 'Вступление', '← Более новые версии', 'Более старые версии →',
    ],
}

ERR = {
    'zh': ['这个页面刚被别人改过。请先复制你的修改，刷新页面后再保存。', '你没有权限做这个修改。'],
    'zh-TW': ['這個頁面剛被別人改過。請先複製你的修改，重新整理後再儲存。', '你沒有權限做這個修改。'],
    'en': ['Someone else just edited this page. Copy your changes, reload, then save again.', 'You don’t have permission to make this change.'],
    'ja': ['このページは他の人が先に編集しました。変更内容をコピーし、再読み込みしてから保存してください。', 'この変更を行う権限がありません。'],
    'ko': ['다른 사람이 방금 이 페이지를 수정했습니다. 변경 내용을 복사하고 새로고침한 뒤 다시 저장하세요.', '이 변경을 할 권한이 없습니다.'],
    'de': ['Jemand hat diese Seite gerade bearbeitet. Kopiere deine Änderungen, lade neu und speichere erneut.', 'Du hast keine Berechtigung für diese Änderung.'],
    'fr': ['Quelqu’un vient de modifier cette page. Copiez vos changements, rechargez, puis enregistrez à nouveau.', 'Vous n’avez pas l’autorisation d’effectuer cette modification.'],
    'es': ['Alguien acaba de editar esta página. Copia tus cambios, recarga y vuelve a guardar.', 'No tienes permiso para hacer este cambio.'],
    'pt': ['Alguém acabou de editar esta página. Copie suas alterações, recarregue e salve de novo.', 'Você não tem permissão para fazer esta alteração.'],
    'it': ['Qualcuno ha appena modificato questa pagina. Copia le tue modifiche, ricarica e salva di nuovo.', 'Non hai il permesso di fare questa modifica.'],
    'ru': ['Эту страницу только что изменил кто-то другой. Скопируйте свои правки, обновите страницу и сохраните снова.', 'У вас нет прав на это изменение.'],
}

for loc, vals in T.items():
    assert len(vals) == len(KEYS), (loc, len(vals))
    p = ROOT / f'{loc}.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    for k, v in zip(KEYS, vals):
        d['Wiki'].setdefault(k, v)
    for k, v in zip(ERR_KEYS, ERR[loc]):
        d['Errors'].setdefault(k, v)
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(loc, 'ok')
