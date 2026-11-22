"""
RetailIQ Centralized Currency Service.

Provides real numerical currency conversion across:
- EUR (€) [Base Rossmann Dataset Currency]
- USD ($)
- GBP (£)
- INR (₹)

Includes disclosed European Central Bank (ECB) benchmark exchange rates,
consistent session-state persistence for Streamlit, and formatted monetary representations.
"""

from __future__ import annotations

from typing import Dict, Optional

# Base currency for the Rossmann Store Sales dataset and retail models
BASE_CURRENCY = "EUR"

# Disclosed reference exchange rates (units of foreign currency per 1 EUR)
# Verified from European Central Bank (ECB) Euro foreign exchange reference rates (europa.eu)
EXCHANGE_RATES: Dict[str, float] = {
    "EUR": 1.0000,
    "USD": 1.1214,
    "GBP": 0.8355,
    "INR": 105.3315,
}

CURRENCY_SYMBOLS: Dict[str, str] = {
    "EUR": "€",
    "USD": "$",
    "GBP": "£",
    "INR": "₹",
}

CURRENCY_NAMES: Dict[str, str] = {
    "EUR": "EUR (€) — Euro",
    "USD": "USD ($) — US Dollar",
    "GBP": "GBP (£) — British Pound",
    "INR": "INR (₹) — Indian Rupee",
}

EXCHANGE_RATE_SOURCE = "European Central Bank (ECB) Reference Rates (europa.eu)"
EFFECTIVE_DATE = "November 10, 2026"


def get_active_currency() -> str:
    """Retrieve the currently selected currency from Streamlit session state or query params, defaulting to EUR."""
    try:
        import streamlit as st
        if hasattr(st, "query_params") and "currency" in st.query_params:
            param_curr = str(st.query_params["currency"]).upper()
            if param_curr in EXCHANGE_RATES:
                if st.session_state.get("selected_currency") != param_curr:
                    st.session_state["selected_currency"] = param_curr
                return param_curr
        return st.session_state.get("selected_currency", BASE_CURRENCY)
    except Exception:
        return BASE_CURRENCY


def set_active_currency(currency_code: str) -> None:
    """Update active currency in Streamlit session state."""
    if currency_code in EXCHANGE_RATES:
        try:
            import streamlit as st
            st.session_state["selected_currency"] = currency_code
        except Exception:
            pass


def convert_currency(
    amount: float,
    from_currency: str = BASE_CURRENCY,
    to_currency: Optional[str] = None,
) -> float:
    """
    Convert a monetary value numerically between supported currencies.
    
    Formula:
        amount_eur = amount / rate(from_currency)
        amount_target = amount_eur * rate(to_currency)
    """
    if to_currency is None:
        to_currency = get_active_currency()

    from_curr = from_currency.upper()
    to_curr = to_currency.upper()

    if from_curr not in EXCHANGE_RATES:
        raise ValueError(f"Unsupported source currency: {from_curr}. Supported: {list(EXCHANGE_RATES.keys())}")
    if to_curr not in EXCHANGE_RATES:
        raise ValueError(f"Unsupported target currency: {to_curr}. Supported: {list(EXCHANGE_RATES.keys())}")

    # Convert to base EUR first, then to target
    amount_in_eur = amount / EXCHANGE_RATES[from_curr]
    converted_amount = amount_in_eur * EXCHANGE_RATES[to_curr]
    return float(converted_amount)


def format_currency(
    amount: float,
    from_currency: str = BASE_CURRENCY,
    to_currency: Optional[str] = None,
    decimals: int = 2,
    compact: bool = False,
    show_original: bool = False,
) -> str:
    """
    Format a monetary value into a localized currency string with actual numerical conversion.
    
    Args:
        amount: Numerical amount in source currency (default EUR).
        from_currency: Original currency of the input amount.
        to_currency: Desired output currency (default active session currency).
        decimals: Number of decimal places (default 2).
        compact: If True, uses compact suffix (e.g. $1.2M, €850K).
        show_original: If True and target != source, appends the original value.
    """
    if to_currency is None:
        to_currency = get_active_currency()

    target_curr = to_currency.upper()
    source_curr = from_currency.upper()

    converted = convert_currency(amount, from_currency=source_curr, to_currency=target_curr)
    symbol = CURRENCY_SYMBOLS.get(target_curr, target_curr)

    if compact:
        abs_val = abs(converted)
        if abs_val >= 1_000_000_000:
            val_str = f"{converted / 1_000_000_000:.{decimals}f}B"
        elif abs_val >= 1_000_000:
            val_str = f"{converted / 1_000_000:.{decimals}f}M"
        elif abs_val >= 1_000:
            val_str = f"{converted / 1_000:.{decimals}f}K"
        else:
            val_str = f"{converted:,.{decimals}f}"
        formatted = f"{symbol}{val_str}"
    else:
        formatted = f"{symbol}{converted:,.{decimals}f}"

    if show_original and target_curr != source_curr:
        orig_symbol = CURRENCY_SYMBOLS.get(source_curr, source_curr)
        formatted += f" (Orig: {orig_symbol}{amount:,.{decimals}f})"

    return formatted


def get_exchange_rate_disclosure() -> str:
    """Return a plain-language summary of exchange rates and effective date."""
    rates_str = " | ".join(
        [f"1 EUR = {CURRENCY_SYMBOLS[c]}{rate:,.4f} {c}" for c, rate in EXCHANGE_RATES.items() if c != "EUR"]
    )
    return f"Exchange Benchmark: {rates_str} (Source: {EXCHANGE_RATE_SOURCE}, {EFFECTIVE_DATE})"

