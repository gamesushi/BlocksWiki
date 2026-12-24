#!/usr/bin/env python3
"""BlocksWiki headless smoke test — logs in as admin and walks the social modules."""
import os, json, time, argparse
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT_DIR = "/tmp/bw-smoke"

# Login (locale zh): form rendered by /zh/login, default mode = login
LOGIN_URL = BASE + "/zh/login"
SEL_ID = 'input[name="identifier"]'
SEL_PASS = 'input[name="password"]'
SEL_SUBMIT = 'button[type="submit"]'

# (url, body_selector_or_Text, screenshot_name, description)
MODULES = [
    (BASE + "/zh",            "main",                 "home",         "首页"),
    (BASE + "/zh/feed",       "text=推荐",             "feed",         "Feed 双Tab(关注+推荐)"),
    (BASE + "/zh/explore",    "text=推荐关注",         "explore",      "探索页推荐"),
    (BASE + "/zh/messages",   "text=smokeb",           "messages",     "私信收件箱"),
    (BASE + "/zh/user/smokeb","text=smokeb",           "user-profile", "用户页(关注/私信/举报)"),
    (BASE + "/zh/block/ylq622nljjhhktmaldoa99de", "text=举报",        "block",        "Block页(举报)"),
    (BASE + "/zh/admin/reports", "text=审核",          "reports",      "管理员审核队列"),
]


def run(url, username, password, out_dir, headless=True):
    os.makedirs(out_dir, exist_ok=True)
    report = {"modules": {}, "consoleErrors": [], "pageErrors": []}

    def snap(page, name):
        p = os.path.join(out_dir, f"{name}.png")
        page.screenshot(path=p, full_page=True)
        return p

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=headless, args=["--no-proxy-server"])
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()
        page.on("console", lambda m: report["consoleErrors"].append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: report["pageErrors"].append(str(e)))

        # 1. Login
        page.goto(LOGIN_URL, wait_until="networkidle", timeout=30000)
        time.sleep(0.5)
        page.fill(SEL_ID, username)
        page.fill(SEL_PASS, password)
        page.click(SEL_SUBMIT)
        # server action redirect -> home (then middleware redirects /zh)
        try:
            page.wait_for_url(lambda url: "/login" not in url.path, timeout=15000)
        except Exception as e:
            report["login"] = {"ok": False, "error": str(e)[:200]}
        time.sleep(2.5)
        snap(page, "01-after-login")
        cookies = ctx.cookies()
        jwt_cookie = next((c for c in cookies if c.get("name") == "jwt"), None)
        if jwt_cookie and jwt_cookie.get("value"):
            with open("/tmp/bw_jwt.txt", "w") as f:
                f.write(jwt_cookie["value"])
        report["login"] = {"ok": "/login" not in page.url, "url": page.url, "jwt_len": len(jwt_cookie.get("value", "")) if jwt_cookie else 0}

        # 2. Walk modules
        for mod_url, body, name, desc in MODULES:
            try:
                page.goto(mod_url, wait_until="networkidle", timeout=30000)
                page.wait_for_timeout(1500)
                found = False
                try:
                    if body.startswith("text="):
                        page.get_by_text(body[5:]).first.wait_for(state="visible", timeout=8000)
                        found = True
                    else:
                        page.wait_for_selector(body, state="visible", timeout=8000)
                        found = True
                except Exception:
                    found = False
                snap(page, f"02-{name}")
                report["modules"][name] = {
                    "desc": desc, "url": mod_url, "opened": True,
                    "rendered": found, "screenshot": f"02-{name}.png",
                }
            except Exception as e:
                report["modules"][name] = {"desc": desc, "opened": False, "rendered": False, "error": str(e)[:240]}

        # 3. Interaction check: click For You tab on feed if present
        try:
            page.goto(BASE + "/zh/feed", wait_until="networkidle", timeout=30000)
            page.get_by_text("推荐", exact=True).first.click(timeout=5000)
            page.wait_for_timeout(1500)
            snap(page, "03-feed-foryou")
            report["feedForYouClick"] = {"ok": True}
        except Exception as e:
            report["feedForYouClick"] = {"ok": False, "error": str(e)[:200]}

        browser.close()

    report_path = os.path.join(out_dir, "report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    print(f"\nScreenshots and report saved to: {out_dir}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=BASE)
    ap.add_argument("--user", default="smoketest")
    ap.add_argument("--pass", dest="password", default="SmokeTest123!")
    ap.add_argument("--out", default=OUT_DIR)
    ap.add_argument("--headed", action="store_true")
    args = ap.parse_args()
    BASE = args.url
    run(args.url, args.user, args.password, args.out, headless=not args.headed)
