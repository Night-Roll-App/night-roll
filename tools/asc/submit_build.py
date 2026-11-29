"""Attach a processed build to an app's 1.0 version and submit it for App Review (the listing and review notes must already be set).
Usage: submit_build.py <appId> <buildNumber>     Only on Josh's explicit "submit <app>"."""
import sys
from asc import call

aid, build = sys.argv[1:3]
s, b = call('GET', f'/v1/builds?filter[app]={aid}&filter[version]={build}&filter[processingState]=VALID')
assert s < 300 and b['data'], f'build {build} not VALID yet: {s} {str(b)[:300]}'
bid = b['data'][0]['id']
s, v = call('GET', f'/v1/apps/{aid}/appStoreVersions?filter[platform]=IOS')
ver = v['data'][0]
vid = ver['id']
print('version', ver['attributes']['versionString'], ver['attributes']['appStoreState'], 'build', build, flush=True)
s, r = call('PATCH', f'/v1/appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': bid}})
print('attach build', s, '' if s < 300 else str(r)[:600], flush=True)
if s >= 300:
    sys.exit(1)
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
sys.exit(0 if s < 300 else 1)
