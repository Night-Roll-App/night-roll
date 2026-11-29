"""Retry PATCH submitted=true on a review submission until Apple accepts it. Usage: retry_submit.py <submissionId> [tries] [gapSeconds]"""
import sys, time
from asc import call

sid = sys.argv[1]
tries = int(sys.argv[2]) if len(sys.argv) > 2 else 10
gap = int(sys.argv[3]) if len(sys.argv) > 3 else 120
for i in range(tries):
    s, r = call('PATCH', f'/v1/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})[:2]
    if s < 300:
        print('SUBMITTED', r['data']['attributes'].get('state'), flush=True)
        sys.exit(0)
    detail = str(r)
    print(f'try {i + 1}: {s}', 'not ready' if 'not ready' in detail else detail[:600], flush=True)
    if 'not ready' not in detail:
        sys.exit(1)
    time.sleep(gap)
print('GAVE UP', flush=True)
sys.exit(2)
