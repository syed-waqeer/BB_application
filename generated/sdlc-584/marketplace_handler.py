def status_callback(request: dict) -> dict:
    id = request.get('id')
    if not id or not isinstance(id, str) or id.strip() == '':
        return {'status': 'rejected', 'error': 'Invalid or missing id parameter.'}
    event = request.get('event')
    if not event or not isinstance(event, str) or event.strip() == '':
        return {'status': 'rejected', 'error': 'Missing or invalid event data.'}
    # Simulate storing the event
    return {'status': 'accepted', 'id': id, 'event': event}
