# VeriSlim Python SDK Example

Zero-dependency Python HTTP client (`verislim_client.py`) for the VeriSlim REST API (`PORT=3460`).

## Start VeriSlim REST server

```bash
npx -y verislim serve
```

## Quick Example

```python
from verislim_client import VeriSlimClient

client = VeriSlimClient(base_url="http://127.0.0.1:3460")
slim = client.compress_cli("npm test", "INFO ok\n" * 20 + "ERROR failed")
print(slim["slimOutput"])
```

## Run tests (standard library only)

```bash
python -m unittest discover -s examples/python-sdk -p "test_*.py"
```
