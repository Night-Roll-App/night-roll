"""Swap the build of a version that is WAITING_FOR_REVIEW: cancel that review submission, wait until it is canceled,
attach the new (processed, VALID) build, append the "what changed" paragraph to the review notes, and submit again.
Usage: swap_build.py <appId> <buildNumber> [notesParagraphFile]
Only on Josh's explicit yes (Retro Player 1.0: build 4 in review -> build 6, 2026-12-02). Needs ASC_KEY_ID/ASC_ISSUER_ID
(. ~/.appstoreconnect/upload.env). Refuses before cancelling anything if the new build is not VALID yet."""
import sys, time
from asc import call

aid, build = sys.argv[1:3]
para = open(sys.argv[3]).read().strip() if len(sys.argv) > 3 else ''

s, b = call('GET', f'/v1/builds?filter[app]={aid}&filter[version]={build}&filter[processingState]=VALID')
assert s < 300 and b['data'], f'build {build} not VALID yet (still processing?): {s} {str(b)[:300]} — nothing was cancelled'
bid = b['data'][0]['id']
s, v = call('GET', f'/v1/apps/{aid}/appStoreVersions?filter[platform]=IOS')
ver = v['data'][0]
vid = ver['id']
print('version', ver['attributes']['versionString'], ver['attributes']['appStoreState'], '-> build', build, flush=True)

s, rs = call('GET', f'/v1/reviewSubmissions?filter[app]={aid}')
waiting = [x for x in rs.get('data', []) if x['attributes']['state'] in ('WAITING_FOR_REVIEW', 'IN_REVIEW')]
for sub in waiting:
    s, r = call('PATCH', f'/v1/reviewSubmissions/{sub["id"]}', {'data': {'type': 'reviewSubmissions', 'id': sub['id'], 'attributes': {'canceled': True}}})
    print('cancel', sub['id'], sub['attributes']['state'], s, '' if s < 300 else str(r)[:600], flush=True)
    if s >= 300:
        sys.exit(1)
    for i in range(40):
        s, r = call('GET', f'/v1/reviewSubmissions/{sub["id"]}')
        st = r['data']['attributes']['state'] if s < 300 else f'HTTP {s}'
        print('  submission', st, flush=True)
        if st not in ('CANCELING', 'WAITING_FOR_REVIEW', 'IN_REVIEW'):
            break
        time.sleep(30)
    else:
        print('still not canceled after 20 min; run again later'); sys.exit(1)

s, r = call('PATCH', f'/v1/appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': bid}})
print('attach build', s, '' if s < 300 else str(r)[:600], flush=True)
if s >= 300:
    sys.exit(1)

if para:
    s, d = call('GET', f'/v1/appStoreVersions/{vid}/appStoreReviewDetail')
    if s < 300 and d and d.get('data'):
        did, notes = d['data']['id'], d['data']['attributes'].get('notes') or ''
        if para not in notes:
            s, r = call('PATCH', f'/v1/appStoreReviewDetails/{did}', {'data': {'type': 'appStoreReviewDetails', 'id': did, 'attributes': {'notes': (notes.rstrip() + '\n\n' + para).strip()}}})
            print('review notes', s, '' if s < 300 else str(r)[:600], flush=True)
    else:
        print('review notes: no review detail found, left as they are', flush=True)

s, rs = call('GET', f'/v1/reviewSubmissions?filter[app]={aid}')
open_subs = [x for x in rs.get('data', []) if x['attributes']['state'] in ('UNRESOLVED_ISSUES', 'READY_FOR_REVIEW')]
if open_subs:
    sid = open_subs[0]['id']
else:
    s, r = call('POST', '/v1/reviewSubmissions', {'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'}, 'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})
    assert s < 300, str(r)[:600]
    sid = r['data']['id']
s, r = call('POST', '/v1/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}}, 'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
print('add item', s, '' if s < 300 else str(r)[:900], flush=True)
s, r = call('PATCH', f'/v1/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})
print('SUBMIT', sid, s, r['data']['attributes'].get('state') if s < 300 else str(r)[:1500], flush=True)
if s >= 300:
    print(f'not accepted yet: python3 retry_submit.py {sid}')
sys.exit(0 if s < 300 else 1)
