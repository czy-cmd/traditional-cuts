# -*- coding: utf-8 -*-
"""纸上生花 4.0 · 本地启动器
安装后双击快捷方式：优先用 Edge / Chrome 的应用窗口（无地址栏）打开本地离线页面；
找不到可用浏览器时用系统默认浏览器打开。页面全部来自安装目录，不访问网络。
"""
import os
import subprocess
import sys
import webbrowser
from pathlib import Path


def base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def app_page(base: Path, main_only: bool) -> Path:
    html = base / "html"
    names = ["纸上生花.html", "index.html"] if main_only else ["index.html", "纸上生花.html"]
    for name in names:
        p = html / name
        if p.exists():
            return p
    # 开发环境：脚本位于 installer/ 时回退到上级目录的 html/
    for parent in [base.parent, base.parent.parent]:
        for name in names:
            p = parent / "html" / name
            if p.exists():
                return p
    return html / "index.html"


def browser_candidates():
    env = os.environ
    out = []
    for root in (env.get("ProgramFiles(x86)"), env.get("ProgramFiles"), env.get("LOCALAPPDATA")):
        if not root:
            continue
        out.append(Path(root) / "Microsoft" / "Edge" / "Application" / "msedge.exe")
        out.append(Path(root) / "Google" / "Chrome" / "Application" / "chrome.exe")
        out.append(Path(root) / "Chromium" / "Application" / "chrome.exe")
    seen = set()
    for p in out:
        key = str(p).lower()
        if key not in seen:
            seen.add(key)
            yield p


def show_error(msg: str):
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, msg, "纸上生花", 0x10)
    except Exception:
        pass


def main() -> int:
    args = sys.argv[1:]
    base = base_dir()
    page = app_page(base, "--main" in args)
    url = page.resolve().as_uri()

    if "--print-url" in args or "--url-out" in args:
        out = None
        if "--url-out" in args:
            i = args.index("--url-out")
            if i + 1 < len(args):
                out = args[i + 1]
        text = url + "\n"
        if out:
            try:
                Path(out).write_text(text, encoding="utf-8")
            except Exception:
                pass
        try:
            sys.stdout.write(text)
            sys.stdout.flush()
        except Exception:
            pass
        return 0

    if not page.exists():
        show_error("找不到本地页面文件：\n" + str(page) + "\n\n请重新安装「纸上生花 4.0」。")
        return 1

    opened = False
    for exe in browser_candidates():
        try:
            if not exe.exists():
                continue
            subprocess.Popen(
                [str(exe), "--app=" + url, "--window-size=1360,860", "--no-first-run", "--no-default-browser-check"],
                close_fds=True,
            )
            opened = True
            break
        except Exception:
            continue
    if not opened:
        try:
            webbrowser.open(url)
        except Exception:
            show_error("无法打开浏览器。\n请手动打开：\n" + str(page))
            return 1
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001
        show_error("启动失败：\n" + str(exc))
        sys.exit(1)
