import os,time,json,subprocess,base64,urllib.request,sys
kid=os.environ['ASC_KEY_ID']; iss=os.environ['ASC_ISSUER_ID']; key=os.path.expanduser(f"~/.appstoreconnect/private_keys/AuthKey_{kid}.p8")
b=lambda d: base64.urlsafe_b64encode(json.dumps(d,separators=(',',':')).encode()).rstrip(b'=')
si=b({"alg":"ES256","kid":kid,"typ":"JWT"})+b'.'+b({"iss":iss,"iat":int(time.time()),"exp":int(time.time())+600,"aud":"appstoreconnect-v1"})
der=subprocess.run(["openssl","dgst","-sha256","-sign",key],input=si,capture_output=True).stdout
def rs(d):
  i=3; lr=d[i]; i+=1; r=d[i:i+lr]; i+=lr+1; ls=d[i]; i+=1; s=d[i:i+ls]
  f=lambda x: x[-32:].rjust(32,b'\0'); return f(r)+f(s)
TOK=(si+b'.'+base64.urlsafe_b64encode(rs(der)).rstrip(b'=')).decode()
def call(method,path,body=None):
  req=urllib.request.Request("https://api.appstoreconnect.apple.com"+path,method=method,data=json.dumps(body).encode() if body else None,headers={"Authorization":"Bearer "+TOK,"Content-Type":"application/json"})
  try:
    r=urllib.request.urlopen(req); t=r.read(); return r.status, (json.loads(t) if t else None)
  except urllib.error.HTTPError as e: return e.code, e.read()
