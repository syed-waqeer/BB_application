def status_callback(request: dict) -> dict:
    id = request.get('id')
    if not id or not isinstance(id, str) or id.strip() == '':
        return {'status': 'rejected', 'error': 'Invalid or missing id parameter.'}
    event = request.get('event')
    if not event:
        return {'status': 'rejected', 'error': 'Missing event data.'}
    # Simulate storing the event
    return {'status': 'accepted'}
