"""Tuner: attach build 7, set review notes from docs/plans/2026-11-28-review-notes-tuner.md, resubmit (Josh: "on build 7: submit", 2026-11-29)."""
import os
from asc import call

AID = '6826748599'
BUILD = '7'
here = os.path.dirname(os.path.abspath(__file__))
lines = open(os.path.join(here, '../../docs/plans/2026-11-28-review-notes-tuner.md')).read().split('\n')
cut = [i for i, l in enumerate(lines) if l.strip() == '---']
notes = '\n'.join(lines[cut[0] + 1:cut[1]]).strip()
assert notes.startswith('Thank you for the review') and 'nightrollapp.com/review/tuner' in notes, notes[:200]
print('notes chars', len(notes))

s, b = call('GET', f'/v1/builds?filter[app]={AID}&filter[version]={BUILD}&filter[processingState]=VALID')
assert s < 300 and b['data'], (s, str(b)[:300])
bid = b['data'][0]['id']
print('build', BUILD, bid)

s, v = call('GET', f'/v1/apps/{AID}/appStoreVersions?filter[platform]=IOS')
ver = v['data'][0]
vid = ver['id']
print('version', ver['attributes']['versionString'], ver['attributes']['appStoreState'])

s, r = call('PATCH', f'/v1/appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': bid}})
print('attach build', s, '' if s < 300 else str(r)[:600])
if s >= 300:
    raise SystemExit(1)

s, d = call('GET', f'/v1/appStoreVersions/{vid}/appStoreReviewDetail')
if d and d.get('data'):
    did = d['data']['id']
    s, r = call('PATCH', f'/v1/appStoreReviewDetails/{did}', {'data': {'type': 'appStoreReviewDetails', 'id': did, 'attributes': {'notes': notes}}})
else:
    s, r = call('POST', '/v1/appStoreReviewDetails', {'data': {'type': 'appStoreReviewDetails', 'attributes': {'notes': notes}, 'relationships': {'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
print('review notes', s, '' if s < 300 else str(r)[:600])
if s >= 300:
    raise SystemExit(1)

s, rs = call('GET', f'/v1/reviewSubmissions?filter[app]={AID}')
open_subs = [x for x in rs.get('data', []) if x['attributes']['state'] in ('UNRESOLVED_ISSUES', 'READY_FOR_REVIEW')]
print('submissions', [(x['id'], x['attributes']['state']) for x in rs.get('data', [])])
if open_subs:
    sid = open_subs[0]['id']
else:
    s, r = call('POST', '/v1/reviewSubmissions', {'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'}, 'relationships': {'app': {'data': {'type': 'apps', 'id': AID}}}}})
    assert s < 300, str(r)[:600]
    sid = r['data']['id']
    s, r = call('POST', '/v1/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}}, 'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
    print('add item', s, '' if s < 300 else str(r)[:600])
s, r = call('PATCH', f'/v1/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})
print('SUBMIT', sid, s, r['data']['attributes'].get('state') if s < 300 else str(r)[:1500])
