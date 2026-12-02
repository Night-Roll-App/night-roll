"""Submit an UPDATE (a new version of a live app) for App Review: create the version if missing, set What's New
from a release-notes file's "## <version>" section, attach a processed build, submit.
Usage: submit_update.py <appId> <versionString> <buildNumber> <ReleaseNotes.md> [--dry]
Only on Josh's explicit go for that app and version."""
import sys, re
from asc import call

aid, vstr, build, notes_path = sys.argv[1:5]
dry = '--dry' in sys.argv

text = open(notes_path).read()
m = re.search(r'^## ' + re.escape(vstr) + r'\s*\n(.*?)(?=^## |\Z)', text, re.S | re.M)
assert m, f'no "## {vstr}" section in {notes_path}'
whats_new = '\n'.join(l.rstrip() for l in m.group(1).strip().splitlines() if l.strip())
assert 0 < len(whats_new) <= 4000, f"What's New is {len(whats_new)} chars"
print("What's New:\n" + whats_new, flush=True)

s, b = call('GET', f'/v1/builds?filter[app]={aid}&filter[version]={build}&filter[preReleaseVersion.version]={vstr}')
assert s < 300 and b['data'], f'build {build} of {vstr} not found: {s} {str(b)[:300]}'
bld = b['data'][0]
state = bld['attributes']['processingState']
print('build', build, state, flush=True)
assert state == 'VALID', f'build {build} is {state}, not VALID yet'
bid = bld['id']

s, v = call('GET', f'/v1/apps/{aid}/appStoreVersions?filter[platform]=IOS&filter[versionString]={vstr}')
assert s < 300, str(v)[:300]
if v['data']:
    vid = v['data'][0]['id']
    print('version', vstr, 'exists:', v['data'][0]['attributes']['appStoreState'], flush=True)
elif dry:
    print('DRY: would create version', vstr); sys.exit(0)
else:
    s, r = call('POST', '/v1/appStoreVersions', {'data': {'type': 'appStoreVersions', 'attributes': {'platform': 'IOS', 'versionString': vstr},
                                                         'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})
    assert s < 300, f'create version {s} {str(r)[:800]}'
    vid = r['data']['id']
    print('created version', vstr, flush=True)

s, loc = call('GET', f'/v1/appStoreVersions/{vid}/appStoreVersionLocalizations')
assert s < 300 and loc['data'], f'no localizations: {s} {str(loc)[:300]}'
if dry:
    print('DRY: would set whatsNew on', [l['attributes']['locale'] for l in loc['data']], 'and attach build', build); sys.exit(0)
for l in loc['data']:
    s, r = call('PATCH', f"/v1/appStoreVersionLocalizations/{l['id']}", {'data': {'type': 'appStoreVersionLocalizations', 'id': l['id'], 'attributes': {'whatsNew': whats_new}}})
    print('whatsNew', l['attributes']['locale'], s, '' if s < 300 else str(r)[:600], flush=True)
    assert s < 300

s, r = call('PATCH', f'/v1/appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': bid}})
print('attach build', s, '' if s < 300 else str(r)[:600], flush=True)
assert s < 300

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
