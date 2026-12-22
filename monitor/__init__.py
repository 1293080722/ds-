"""Daily strategy indicator monitor for the 投资科学 local replica.

The production monitor uses only Python's standard library.  It fetches the
public strategy/indicator endpoints, merges real-time ETF quotes for intraday
KDJ/rotation decisions, evaluates every published strategy and renders/email
an auditable buy/sell trigger report.
"""

__version__ = "1.0.0"
