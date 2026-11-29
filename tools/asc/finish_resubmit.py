"""After canceling a rejected reviewSubmission: wait until it is CANCELED, then add the version to the open
READY_FOR_REVIEW submission and submit. Usage: finish_resubmit.py <appId> <versionId> <oldSubmissionId>"""
import sys, time
from asc import call

aid, vid, old = sys.argv[1:4]
for i in range(20):
    s, r = call('GET', f'/v1/reviewSubmissions/{old}')[:2]
    st = r['data']['attributes']['state'] if s < 300 else f'HTTP {s}'
    print('old submission', st, flush=True)
    if st not in ('CANCELING',):
        break
    time.sleep(30)
s, rs = call('GET', f'/v1/reviewSubmissions?filter[app]={aid}&filter[state]=READY_FOR_REVIEW')[:2]
sid = rs['data'][0]['id']
s, r = call('POST', '/v1/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}}, 'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})[:2]
print('add item', s, '' if s < 300 else str(r)[:800], flush=True)
if s >= 300:
    sys.exit(1)
s, r = call('PATCH', f'/v1/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})[:2]
print('SUBMIT', sid, s, r['data']['attributes'].get('state') if s < 300 else str(r)[:1200], flush=True)
sys.exit(0 if s < 300 else 1)
