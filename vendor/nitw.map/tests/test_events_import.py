from tools.events_import import build, category_of, trim

VENUES = {'way/1': 'Seminar Hall Complex'}


def test_trim_keeps_whole_sentences_under_the_limit():
    text = 'First point. ' * 60
    out = trim(text, 500)
    assert len(out) <= 500 and out.endswith('.')
    assert trim('short') == 'short'


def test_types_become_map_categories():
    assert category_of('Competition') == 'other' and category_of('Demonstration') == 'workshop'
    assert category_of('') == 'other'


def test_contact_columns_never_reach_the_file_and_gaps_are_reported():
    events = [{'title': 'Quiz', 'desc': 'A quiz.', 'poc': 'Someone 9876543210', 'type of event': 'Game',
               'club/society': 'Quiz Club', 'imgsrc': '/posters26/q.png'}]
    schedule = [{'title': 'Quiz', 'venue': 'seminar hall complex', 'start': '2026-10-30 10:00', 'end': '2026-10-30 12:00'},
                {'title': 'Quiz', 'venue': 'Seminar Hall Complex', 'start': '2026-10-31 10:00', 'end': '2026-10-31 12:00'},
                {'title': 'Lost', 'venue': '', 'start': '', 'end': ''}]
    records, problems = build(events, schedule, VENUES, poster=lambda path: b'img')
    assert len(records) == 2 and problems == ['Lost: no venue or time in the schedule']
    quiz = records[0]
    assert quiz['anchor'] == 'way/1' and quiz['startsAt'] == '2026-10-30T10:00:00+05:30' and quiz['poster']
    assert '9876543210' not in str(records) and 'poc' not in quiz


def test_a_scheduled_item_missing_from_the_sheet_still_loads_and_names_can_differ():
    events = [{'title': 'DEFCON', 'desc': 'Hack.', 'type of event': 'Competition', 'club/society': 'Cyber Club'}]
    schedule = [{'title': 'Deffcon', 'venue': 'Seminar Hall Complex', 'start': '2026-10-31 09:00', 'end': '2026-10-31 11:00',
                 'source': 'DEFCON'},
                {'title': 'Blackout', 'venue': 'Seminar Hall Complex', 'start': '2026-10-30 09:00', 'end': '2026-10-30 11:00'}]
    records, problems = build(events, schedule, VENUES)
    assert problems == []
    assert records[0]['organizer'] == 'Cyber Club' and records[0]['description'] == 'Hack.'
    assert records[1]['organizer'] == "Technozion'26" and 'description' not in records[1]


def test_a_poster_file_named_like_the_event_wins_over_the_fest_site(tmp_path):
    (tmp_path / 'meta-magic.jpg').write_bytes(b'x')
    from tools.events_import import folder
    schedule = [{'title': 'Meta Magic', 'venue': 'Seminar Hall Complex', 'start': '2026-10-30 09:00', 'end': '2026-10-30 11:00'}]
    asked = []
    records, _ = build([{'title': 'Meta Magic', 'imgsrc': '/posters26/old.png'}], schedule, VENUES,
                       poster=lambda path: asked.append(path) or b'img', local=folder(str(tmp_path)))
    assert asked == [str(tmp_path / 'meta-magic.jpg')] and records[0]['poster']


def test_a_schedule_row_can_name_a_stall():
    from tools.events_import import stalls_of
    stalls = stalls_of({'features': [{'properties': {'amenity': 'stall', 'id': 'poi-1', 'name': 'Stall 4'}}]})
    schedule = [{'title': 'AI Gambit', 'venue': 'Stall 4', 'start': '2026-10-31 09:00', 'end': '2026-10-31 12:00', 'room': 'Stalls 4'}]
    records, problems = build([], schedule, VENUES, stalls=stalls)
    assert problems == [] and records[0]['anchor'] == 'poi-1' and records[0]['room'] == 'Stalls 4'
