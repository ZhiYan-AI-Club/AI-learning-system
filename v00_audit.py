"""Offline, aggregate-only audit. Run: python -X utf8 v00_audit.py EXPORT.json"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path


def audit(data):
    counts = defaultdict(Counter)
    pages = set()
    for exam in data['exams']:
        for paper in exam['papers']:
            group = counts[paper['subject']]
            group['papers'] += 1
            images = paper.get('imagesLocal') or []
            pages.update(images)
            group['with_pages'] += bool(images)
            errors = defaultdict(list)
            for error in paper.get('errors') or []:
                errors[str(error['number']).strip()].append(error)
            for item in paper['topics']:
                group['items'] += 1
                subs = item.get('subTopics') or []
                if not subs:
                    continue
                score, full = float(item['score']), float(item['fullScore'])
                assert 0 <= score <= full and full > 0
                label = 'zero' if not score else 'full' if score == full else 'partial'
                group[label] += 1
                group['multi'] += len(subs) > 1
                matches = errors[str(item['title']).strip()]
                if len(matches) == 1 and (matches[0].get('content') or '').strip():
                    group['stem_' + label] += 1
                    group['stem_multi'] += len(subs) > 1
                    group['score_diff'] += float(matches[0]['score']) != score
                group['ambiguous'] += len(matches) > 1
    hw = [item for work in data['homeworks'] for item in work['topics']]
    answers = Counter()
    for item in hw:
        value = '' if item.get('answer') is None else str(item['answer']).strip()
        if not value:
            key = 'empty'
        elif re.fullmatch('[A-Ha-h]+', value):
            key = 'letters'
        elif value in ('+', '-'):
            key = value
        else:
            key = 'other'
        answers[key] += 1
    return dict(exams=len(data['exams']), pages=len(pages), local_pages=sum(Path(i).is_file() for i in pages),
                totals=sum(counts.values(), Counter()), subjects=dict(counts), homework=len(data['homeworks']),
                homework_items=len(hw), answers=answers, homework_fields=sorted(set().union(*(t.keys() for t in hw))))


if __name__ == '__main__':
    print(json.dumps(audit(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'))), ensure_ascii=False, indent=2))
