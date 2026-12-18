def statusCallback(request):
    # Validate input
    if 'event' not in request or 'productOrder' not in request['event'] or 'id' not in request['event']['productOrder']:
        return {'status': 'rejected', 'error': 'Invalid input: Missing required fields.'}, 400
    order_id = request['event']['productOrder']['id']
    # Store the event
    store.put("event", hexKey(), { **request, 'orderId': order_id, 'receivedBy': 'marketplace' })
    return {'status': 'success'}, 200
