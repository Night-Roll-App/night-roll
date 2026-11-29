import sys, json
from asc import call


def submit(name, aid):
    s, r = call('PATCH', f'/v1/apps/{aid}', {'data': {'type': 'apps', 'id': aid, 'attributes': {'contentRightsDeclaration': 'DOES_NOT_USE_THIRD_PARTY_CONTENT'}}})
    print(name, 'content rights', s, '' if s < 300 else str(r)[:300])
    s, v = call('GET', f'/v1/apps/{aid}/appStoreVersions?filter[platform]=IOS&include=build')
    ver = v['data'][0]
    vid = ver['id']
    b = [x for x in v.get('included', []) if x['type'] == 'builds']
    print(name, 'version state', ver['attributes']['appStoreState'], '| build', b[0]['attributes']['version'] if b else 'NONE')
    if not b:
        print(name, 'no build selected; not submitting')
        return
    s, rs = call('GET', f'/v1/reviewSubmissions?filter[app]={aid}&filter[state]=READY_FOR_REVIEW')
    if rs.get('data'):
        sid = rs['data'][0]['id']
    else:
        s, r = call('POST', '/v1/reviewSubmissions', {'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'}, 'relationships': {'app': {'data': {'type': 'apps', 'id': aid}}}}})
        if s >= 300:
            print(name, 'create submission', s, str(r)[:800])
            return
        sid = r['data']['id']
    s, r = call('POST', '/v1/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}}, 'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
    print(name, 'add item', s, '' if s < 300 else str(r)[:1500])
    if s >= 300 and 'already' not in str(r).lower():
        return
    s, r = call('PATCH', f'/v1/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})
    print(name, 'SUBMIT', s, r['data']['attributes'].get('state') if s < 300 else str(r)[:1500])


for a in sys.argv[1:]:
    n, i = a.split('=')
    submit(n, i)
