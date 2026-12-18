
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from firebase_admin import firestore


DEFAULT_TIMEZONE = "Asia/Kolkata"


# ==========================================
# 1. VALIDATE GARDEN TIMEZONE
# ==========================================

def get_local_timezone(
    timezone_name=DEFAULT_TIMEZONE
):

    timezone_name = timezone_name or DEFAULT_TIMEZONE

    try:

        return ZoneInfo(timezone_name)

    except (ZoneInfoNotFoundError, ValueError, TypeError) as e:

        raise ValueError(
            f"Invalid garden timezone: {timezone_name}"
        ) from e


# ==========================================
# 2. CONVERT TIMESTAMP TO UTC
# ==========================================

def to_utc(timestamp):

    if isinstance(timestamp, str):

        timestamp = datetime.fromisoformat(timestamp)

    if not isinstance(timestamp, datetime):

        raise ValueError("Invalid timestamp")

    if timestamp.tzinfo is None:

        raise ValueError(
            "Timestamp must include timezone"
        )

    return timestamp.astimezone(timezone.utc)


# ==========================================
# 3. GET CURRENT LOCAL DATE
# ==========================================

def get_local_today(
    timezone_name=DEFAULT_TIMEZONE
):

    local_timezone = get_local_timezone(
        timezone_name
    )

    return datetime.now(local_timezone).date()


# ==========================================
# 4. CHECK WHETHER PLANT IS WATERED TODAY
# ==========================================

def is_watered_today(
    last_watered_at,
    timezone_name=DEFAULT_TIMEZONE
):

    if last_watered_at is None:

        return False

    local_timezone = get_local_timezone(
        timezone_name
    )

    today = get_local_today(timezone_name)

    watered_date = to_utc(
        last_watered_at
    ).astimezone(
        local_timezone
    ).date()

    return watered_date == today


# ==========================================
# 5. CHECK NOTIFICATION ELIGIBILITY
# ==========================================

def should_send_irrigation_notification(
    last_watered_at,
    last_notification_at,
    timezone_name=DEFAULT_TIMEZONE
):

    if is_watered_today(
        last_watered_at,
        timezone_name
    ):

        return False

    if is_watered_today(
        last_notification_at,
        timezone_name
    ):

        return False

    return True


# ==========================================
# 6. TRANSACTIONAL IRRIGATION RECORDING
# ==========================================

@firestore.transactional
def _record_irrigation(
    transaction,
    crop_ref,
    timezone_name
):

    document = crop_ref.get(
        transaction=transaction
    )

    if not document.exists:

        raise ValueError("Crop not found")

    data = document.to_dict()

    if data.get("status") != "growing":

        return {
            "status": "skipped",
            "message": "Plant is not growing"
        }

    if is_watered_today(
        data.get("last_watered_at"),
        timezone_name
    ):

        return {
            "status": "already_watered",
            "message": "Plant already watered today"
        }

    transaction.update(crop_ref, {

        "last_watered_at":
            firestore.SERVER_TIMESTAMP,

        "watering_count":
            firestore.Increment(1),

        "scheduled_notification_at":
            firestore.DELETE_FIELD,

        "scheduled_notification_date":
            firestore.DELETE_FIELD

    })

    return {
        "status": "success",
        "message": "Irrigation recorded successfully"
    }


def record_irrigation(
    crop_ref,
    timezone_name=DEFAULT_TIMEZONE
):

    transaction = firestore.client().transaction()

    return _record_irrigation(
        transaction,
        crop_ref,
        timezone_name
    )


# ==========================================
# 7. RETRIEVE IRRIGATION HISTORY
# ==========================================

def get_irrigation_history(crop_ref):

    document = crop_ref.get()

    if not document.exists:

        raise ValueError("Crop not found")

    data = document.to_dict()

    return {

        "last_watered_at":
            data.get("last_watered_at"),

        "last_notification_at":
            data.get("last_notification_at"),

        "watering_count":
            data.get("watering_count", 0),

        "scheduled_notification_at":
            data.get("scheduled_notification_at"),

        "scheduled_notification_date":
            data.get("scheduled_notification_date")

    }


# ==========================================
# 8. CHECK WHETHER CROP CAN BE NOTIFIED
# ==========================================

def can_notify_crop(
    crop_ref,
    timezone_name=DEFAULT_TIMEZONE
):

    history = get_irrigation_history(crop_ref)

    return should_send_irrigation_notification(

        history["last_watered_at"],

        history["last_notification_at"],

        timezone_name

    )


# ==========================================
# 9. CALCULATE DAYS SINCE LAST WATERING
# ==========================================

def get_days_since_watering(
    last_watered_at,
    timezone_name=DEFAULT_TIMEZONE
):

    if last_watered_at is None:

        return None

    local_timezone = get_local_timezone(
        timezone_name
    )

    today = get_local_today(timezone_name)

    watered_date = to_utc(
        last_watered_at
    ).astimezone(
        local_timezone
    ).date()

    return max(
        0,
        (today - watered_date).days
    )


# ==========================================
# 10. SAVE SCHEDULED NOTIFICATION
# ==========================================

@firestore.transactional
def _save_schedule(
    transaction,
    crop_ref,
    scheduled_time,
    timezone_name
):

    document = crop_ref.get(
        transaction=transaction
    )

    if not document.exists:

        raise ValueError("Crop not found")

    data = document.to_dict()

    if data.get("status") != "growing":

        return {
            "status": "skipped",
            "reason": "Plant is not growing"
        }

    eligible = should_send_irrigation_notification(

        data.get("last_watered_at"),

        data.get("last_notification_at"),

        timezone_name

    )

    if not eligible:

        return {
            "status": "skipped",
            "reason": "Already watered or notified today"
        }


    # Preserve an existing schedule

    existing_time = data.get(
        "scheduled_notification_at"
    )

    if existing_time is not None:

        return {
            "status": "already_scheduled",
            "scheduled_notification_at":
                existing_time.isoformat()
        }


    # Ensure schedule is still in the future

    scheduled_utc = to_utc(scheduled_time)

    if scheduled_utc <= datetime.now(timezone.utc):

        raise ValueError(
            "Scheduled time must be in the future"
        )


    # Calculate notification date using garden timezone

    local_timezone = get_local_timezone(
        timezone_name
    )

    scheduled_local = scheduled_utc.astimezone(
        local_timezone
    )


    # Store timestamp in UTC
    # Store notification date in garden local time

    transaction.update(crop_ref, {

        "scheduled_notification_at":
            scheduled_utc,

        "scheduled_notification_date":
            scheduled_local.date().isoformat()

    })

    return {

        "status": "scheduled",

        "scheduled_notification_at":
            scheduled_local.isoformat()

    }


def save_scheduled_notification(
    crop_ref,
    notification_time,
    timezone_name=DEFAULT_TIMEZONE
):

    get_local_timezone(timezone_name)

    scheduled_time = to_utc(
        notification_time
    )

    if scheduled_time <= datetime.now(timezone.utc):

        raise ValueError(
            "Scheduled time must be in the future"
        )

    transaction = firestore.client().transaction()

    return _save_schedule(

        transaction,

        crop_ref,

        scheduled_time,

        timezone_name

    )


# ==========================================
# 11. RETRIEVE SCHEDULED NOTIFICATION
# ==========================================

def get_scheduled_notification(crop_ref):

    document = crop_ref.get()

    if not document.exists:

        raise ValueError("Crop not found")

    data = document.to_dict()

    return {

        "scheduled_notification_at":
            data.get("scheduled_notification_at"),

        "scheduled_notification_date":
            data.get("scheduled_notification_date")

    }


# ==========================================
# 12. CLEAR SCHEDULED NOTIFICATION
# ==========================================

@firestore.transactional
def _clear_schedule(
    transaction,
    crop_ref,
    expected_time
):

    document = crop_ref.get(
        transaction=transaction
    )

    if not document.exists:

        return False

    current_time = document.to_dict().get(
        "scheduled_notification_at"
    )

    if current_time is None:

        return False

    if expected_time is None:

        return False


    # Prevent clearing a newer schedule

    if to_utc(current_time) != to_utc(expected_time):

        return False

    transaction.update(crop_ref, {

        "scheduled_notification_at":
            firestore.DELETE_FIELD,

        "scheduled_notification_date":
            firestore.DELETE_FIELD

    })

    return True


def clear_scheduled_notification(
    crop_ref,
    expected_time
):

    transaction = firestore.client().transaction()

    return _clear_schedule(

        transaction,

        crop_ref,

        expected_time

    )


# ==========================================
# 13. CHECK WHETHER NOTIFICATION IS DUE
# ==========================================

def is_notification_due(
    scheduled_time,
    timezone_name=DEFAULT_TIMEZONE,
    grace_minutes=15
):

    if scheduled_time is None:

        return False

    get_local_timezone(timezone_name)

    now = datetime.now(timezone.utc)

    scheduled_utc = to_utc(scheduled_time)

    expiry_time = scheduled_utc + timedelta(
        minutes=grace_minutes
    )

    return scheduled_utc <= now < expiry_time


# ==========================================
# 14. CHECK WHETHER SCHEDULE HAS EXPIRED
# ==========================================

def is_schedule_expired(
    scheduled_time,
    timezone_name=DEFAULT_TIMEZONE,
    grace_minutes=15
):

    if scheduled_time is None:

        return False

    get_local_timezone(timezone_name)

    now = datetime.now(timezone.utc)

    scheduled_utc = to_utc(scheduled_time)

    expiry_time = scheduled_utc + timedelta(
        minutes=grace_minutes
    )

    return now >= expiry_time
