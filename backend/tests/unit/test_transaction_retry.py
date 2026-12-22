import pytest

from unittest.mock import Mock
from fastapi import HTTPException
from google.api_core.exceptions import Aborted


pytestmark = pytest.mark.unit


@pytest.fixture
def retry_setup(monkeypatch):

    # Prevent production Firebase initialization.
    import sys
    from types import ModuleType

    fake_db = Mock()

    fake_config = ModuleType("firebase_config")
    fake_config.db = fake_db

    monkeypatch.setitem(
        sys.modules,
        "firebase_config",
        fake_config
    )

    from services import seller_service

    monkeypatch.setattr(
        seller_service, "db", fake_db
    )

    sleep = Mock()

    monkeypatch.setattr(
        seller_service.time, "sleep", sleep
    )

    jitter = Mock(side_effect=lambda low, high: high)

    monkeypatch.setattr(
        seller_service.random, "uniform", jitter
    )

    return seller_service, fake_db, sleep, jitter


def test_first_attempt_success(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(return_value="success")

    assert service.execute_with_retry(operation) == "success"

    assert operation.call_count == 1
    sleep.assert_not_called()


def test_retry_after_aborted(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(side_effect=[
        Aborted("Transaction conflict"),
        "success"
    ])

    assert service.execute_with_retry(operation) == "success"

    assert operation.call_count == 2
    assert sleep.call_count == 1


def test_multiple_retries(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(side_effect=[
        Aborted("Conflict 1"),
        Aborted("Conflict 2"),
        Aborted("Conflict 3"),
        "success"
    ])

    assert service.execute_with_retry(operation) == "success"

    assert operation.call_count == 4
    assert sleep.call_count == 3


def test_exponential_backoff(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(side_effect=[
        Aborted("Conflict 1"),
        Aborted("Conflict 2"),
        Aborted("Conflict 3"),
        "success"
    ])

    service.execute_with_retry(operation)

    delays = [
        call.args[0]
        for call in sleep.call_args_list
    ]

    assert delays == pytest.approx([
        0.2, 0.4, 0.8
    ])


def test_random_jitter(retry_setup):

    service, db, sleep, jitter = retry_setup

    jitter.side_effect = None
    jitter.return_value = 0.1

    operation = Mock(side_effect=[
        Aborted("Conflict"),
        "success"
    ])

    service.execute_with_retry(operation)

    jitter.assert_called_once_with(0, 0.2)
    sleep.assert_called_once_with(0.1)


def test_retry_exhaustion(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(
        side_effect=Aborted("Persistent conflict")
    )

    with pytest.raises(HTTPException) as error:

        service.execute_with_retry(operation)

    assert error.value.status_code == 503
    assert operation.call_count == 4
    assert sleep.call_count == 3


def test_retry_after_header(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(
        side_effect=Aborted("Conflict")
    )

    with pytest.raises(HTTPException) as error:

        service.execute_with_retry(operation)

    assert error.value.headers["Retry-After"] == "2"


@pytest.mark.parametrize(
    "status_code",
    [400, 403, 409]
)
def test_business_errors_not_retried(
    retry_setup, status_code
):

    service, db, sleep, jitter = retry_setup

    operation = Mock(
        side_effect=HTTPException(
            status_code=status_code,
            detail="Business validation failed"
        )
    )

    with pytest.raises(HTTPException) as error:

        service.execute_with_retry(operation)

    assert error.value.status_code == status_code
    assert operation.call_count == 1
    sleep.assert_not_called()


def test_unexpected_value_error(retry_setup):

    service, db, sleep, jitter = retry_setup

    operation = Mock(
        side_effect=ValueError("Invalid data")
    )

    with pytest.raises(ValueError):

        service.execute_with_retry(operation)

    assert operation.call_count == 1
    sleep.assert_not_called()


def test_fresh_transaction_on_retry(retry_setup):

    service, db, sleep, jitter = retry_setup

    first_transaction = Mock()
    second_transaction = Mock()

    db.transaction.side_effect = [
        first_transaction,
        second_transaction
    ]

    def operation(transaction):

        if transaction is first_transaction:

            try:
                raise Aborted("Transaction conflict")

            except Aborted as error:

                raise ValueError(
                    "Failed to commit transaction in 5 attempts."
                ) from error

        return "success"

    assert service.execute_with_retry(operation) == "success"

    assert db.transaction.call_count == 2

    for call in db.transaction.call_args_list:

        assert call.kwargs["max_attempts"] == 5