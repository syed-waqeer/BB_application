def status_callback(request):
    event = request.get('event')
    if not event or 'productOrder' not in event or 'id' not in event['productOrder']:
        return {'error': 'Invalid input: productOrder.id is required'}, 400
    order_id = event['productOrder']['id']
    store.put('event', hexKey(), {**request, 'orderId': order_id, 'receivedBy': 'marketplace'})
    return {'message': 'Event received successfully'}, 200
