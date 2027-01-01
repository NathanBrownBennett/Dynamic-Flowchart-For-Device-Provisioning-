"""Start the browser suite's isolated fixture app with its explicit test bypass."""

import os

from app import app


app.config.update(TESTING=True, PRODUCT_LICENSE_TEST_BYPASS=True)

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=int(os.environ.get('PORT', '8012')))
