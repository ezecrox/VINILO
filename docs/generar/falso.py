import json,http.server
from seed_inf import inf
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(s):
        s.rfile.read(int(s.headers['content-length'])); b=json.dumps({'model':'demo','usage':{'input_tokens':1,'output_tokens':1},'stop_reason':'tool_use','content':[{'type':'tool_use','id':'x','name':'entregar_informe','input':inf}]}).encode()
        s.send_response(200); s.send_header('content-type','application/json'); s.end_headers(); s.wfile.write(b)
    def log_message(s,*a): pass
http.server.HTTPServer(('127.0.0.1',3999),H).serve_forever()
