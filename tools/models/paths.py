"""Where the asset pipeline reads and writes. Set RACE_WORK to keep intermediates elsewhere."""
import os

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RACE_WORK', '/tmp/race-work')
os.makedirs(WORK, exist_ok=True)
os.makedirs(os.path.join(WORK, 'imp'), exist_ok=True)
os.chdir(WORK)
