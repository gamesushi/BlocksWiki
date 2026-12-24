#!/usr/bin/env python3
"""
按品牌批量修正美妆单品的地区（productAttrs.region 与筛选列 facet_region）。

原因：导入脚本（scripts/ingest/parse-cosme.mjs）从标签和描述里找"日系 / 韩国"之类的关键词推断地区，
不看品牌，所以韩国品牌 etude 的商品只要带"日系彩妆"标签就被标成日系；另有约 8 万件没有地区。

做法：品牌 → 产地 对照表（scripts/data/brand-regions.json），表里的品牌以对照表为准，
不在表里的品牌一律不动。每一行改动都写进 CSV，可以用 --undo 原样还原。

用法（先停 Strapi，避免并发写；改完重启让分面缓存失效）：
  python3 scripts/fix-brand-regions.py --dry-run        只统计，不写库
  python3 scripts/fix-brand-regions.py                  执行，生成 scripts/data/region-fix-<时间>.csv
  python3 scripts/fix-brand-regions.py --undo <csv>     按 CSV 还原
"""
import argparse
import csv
import datetime
import json
import pathlib
import sqlite3
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DB = ROOT / 'api/.tmp/data.db'
MAP = ROOT / 'scripts/data/brand-regions.json'
VALID = {'日系', '韩系', '台系', '欧美', '国货', '其他'}


def load_map() -> dict[str, str]:
    raw = json.loads(MAP.read_text(encoding='utf-8'))
    out: dict[str, str] = {}
    for region, brands in raw.items():
        if region.startswith('_'):
            continue
        if region not in VALID:
            sys.exit(f'对照表里有非法地区：{region}')
        for b in brands:
            if b in out and out[b] != region:
                sys.exit(f'品牌重复且地区冲突：{b}（{out[b]} / {region}）')
            out[b] = region
    return out


def run(dry: bool) -> None:
    mapping = load_map()
    con = sqlite3.connect(DB)
    known = {r[0] for r in con.execute("select distinct facet_brand from blocks where template_key='beauty'")}
    missing = sorted(b for b in mapping if b not in known)
    if missing:
        print(f'提示：对照表里有 {len(missing)} 个品牌在库里找不到（拼写不一致？），已跳过：', missing[:10])

    rows = con.execute(
        "select document_id, facet_brand, facet_region from blocks where template_key='beauty' and facet_brand in (%s)"
        % ','.join('?' * len(mapping)),
        list(mapping),
    ).fetchall()
    changes = [(doc, brand, old, mapping[brand]) for doc, brand, old in rows if old != mapping[brand]]

    stat: dict[tuple, int] = {}
    for _, _, old, new in changes:
        stat[(old or '(空)', new)] = stat.get((old or '(空)', new), 0) + 1
    print(f'涉及品牌 {len(mapping) - len(missing)} 个，单品 {len(rows)} 件，需要改动 {len(changes)} 件：')
    for (old, new), n in sorted(stat.items(), key=lambda x: -x[1]):
        print(f'  {old:>4} → {new}：{n}')
    if dry:
        return

    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    log = ROOT / f'scripts/data/region-fix-{stamp}.csv'
    with log.open('w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['document_id', 'brand', 'old_region', 'new_region'])
        w.writerows(changes)
    with con:
        con.executemany(
            "update blocks set facet_region = ?, product_attrs = json_set(product_attrs, '$.region', ?) where document_id = ?",
            [(new, new, doc) for doc, _, _, new in changes],
        )
        # 搜索语料里也带着地区（见 block lifecycles 的 productAttrsSearchText）：
        # 旧地区不在标签里时换成新地区；原来没有地区的追加新地区
        for doc, _, old, new in changes:
            st, tags = con.execute(
                "select coalesce(search_text,''), coalesce(json_extract(product_attrs,'$.tags'),'[]') from blocks where document_id=?",
                (doc,),
            ).fetchone()
            if old and old in st and old not in json.loads(tags):
                st = st.replace(old, new)
            elif new not in st:
                st = (st + ' ' + new)[:5000]
            con.execute("update blocks set search_text=? where document_id=?", (st, doc))
    print(f'已写入。改动记录：{log}')


def undo(path: str) -> None:
    con = sqlite3.connect(DB)
    with open(path, encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    with con:
        for r in rows:
            old = r['old_region'] or None
            if old is None:
                con.execute(
                    "update blocks set facet_region = NULL, product_attrs = json_set(product_attrs, '$.region', json('null')) where document_id = ?",
                    (r['document_id'],),
                )
            else:
                con.execute(
                    "update blocks set facet_region = ?, product_attrs = json_set(product_attrs, '$.region', ?) where document_id = ?",
                    (old, old, r['document_id']),
                )
    print(f'已还原 {len(rows)} 件。')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--undo')
    a = ap.parse_args()
    if a.undo:
        undo(a.undo)
    else:
        run(a.dry_run)
