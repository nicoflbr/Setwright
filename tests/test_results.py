"""The app window reads what is typed in JavaScript, the log in Python. Both have to understand the same."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from setwright import text

SCRIPT = Path(__file__).parent.parent / "setwright" / "web" / "js" / "results.js"
SETS = ["", "12", "12 reps", "12reps/8", "10, 8, 5", "10 8 5", "7,5", "7,5/8", "3x12", "3 × 7,5", "12x", "21x5", "1:30", "1:30/45", "2 min", "1,5 min/90", "40 sec/35 s",
        "12 Wdh.", "10/-/8", "10/–/8", "abc", "-5", "zwölf", "12kg", "12-10-8", "9 reps / 8", "/10/", "10;8", "30 Sek.", "0", "2 mins"]
RESTS = ["90", "2 min", "1:30", "90 sec", "", "2,5 min", "90s"]


@unittest.skipUnless(shutil.which("node"), "needs Node")
class ResultsTest(unittest.TestCase):
    def test_same_as_python(self):
        code = "import {cleanSets, readableSets, readRest} from %s; const [s, r] = JSON.parse(process.argv[1]); console.log(JSON.stringify([s.map(x => [cleanSets(x), readableSets(x)]), r.map(readRest)]))" % json.dumps(SCRIPT.as_uri())
        answer = subprocess.run(["node", "--input-type=module", "-e", code, json.dumps([SETS, RESTS])], capture_output=True, encoding="utf-8", check=True)
        sets, rests = json.loads(answer.stdout)
        for typed, found in zip(SETS, sets):
            self.assertEqual(found, [text.clean_sets(typed), text.readable_sets(typed)], typed)
        self.assertEqual(rests, [text.parse_rest(r) for r in RESTS])
