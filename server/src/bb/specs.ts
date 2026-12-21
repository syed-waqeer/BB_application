def get_or_create_customer_service_account(request: dict) -> dict:
    if 'accountId' not in request:
        return {'status': 'rejected', 'error': 'Missing required field: accountId'}
    # Simulate creating or getting the customer service account
    account_id = request['accountId']
    # Assume account creation logic here
    return {'status': 'accepted'}
