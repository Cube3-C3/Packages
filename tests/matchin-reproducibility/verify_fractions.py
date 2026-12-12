from verify_tasks import *
if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--chromium',default=shutil.which('chromium'))
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=ROOT))
    Thread(target=server.serve_forever,daemon=True).start()
    reports={}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium)
        for path in ['index.html','build/Matchin.html']:
            page=browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/Matchin/{path}')
            ready(page)
            reports[path]=page.evaluate(Path(__file__).with_name('fraction_cases.js').read_text())
            print(path,reports[path])
            page.close()
    args.out.write_text(json.dumps(reports,ensure_ascii=False,indent=2))
