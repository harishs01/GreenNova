
import requests
from getpass import getpass
from datetime import date, timedelta
from uuid import uuid4

# ==================================================
# CONFIGURATION
# ==================================================

BASE_URL = "http://127.0.0.1:8000"

CID = "hDHOakaizFZYLJpEDBIA"
PID = "fCbOGh4yILxLEIBKwbzA"

HARISH_UID = "vqyXEFRMgFbvHvPd2DvahhOfRDn1"
HARSHU_UID = "JkabzeZ3GWdeQDeAsvMXP9uJqoj2"

COMMUNITY_URL = f"{BASE_URL}/communities/{CID}"
PROJECT_URL = f"{COMMUNITY_URL}/projects/{PID}"

HARISH_TOKEN = getpass("Enter Harish ID Token: ").strip()
HARSHU_TOKEN = getpass("Enter Harshu ID Token: ").strip()

passed = []
failed = []
skipped = []


# ==================================================
# AUTOMATED TEST HELPER
# ==================================================

def test(name, method, url, token=None,
         body=None, expected=200):

    headers = {}

    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:

        response = requests.request(
            method,
            url,
            headers=headers,
            json=body,
            timeout=30
        )

        try:
            result = response.json()
        except ValueError:
            result = response.text

        if response.status_code == expected:

            print(f"[PASS] {name}")
            passed.append(name)

        else:

            print(f"[FAIL] {name}")
            print("Expected:", expected)
            print("Received:", response.status_code)
            print("Response:", result)

            failed.append(name)

        return response.status_code, result

    except requests.RequestException as error:

        print(f"[FAIL] {name}")
        print(error)

        failed.append(name)

        return None, None


def check(name, condition):

    if condition:

        print(f"[PASS] {name}")
        passed.append(name)

    else:

        print(f"[FAIL] {name}")
        failed.append(name)


def skip(name, reason):

    print(f"[SKIP] {name}: {reason}")
    skipped.append(name)


# ==================================================
# VERIFY SERVER AND TOKENS
# ==================================================

print("\n========== PRE-CHECK ==========")

status, project = test(
    "Existing project accessible",
    "GET",
    PROJECT_URL,
    HARISH_TOKEN
)

if status != 200:
    raise SystemExit("Check server and Harish token")

if project["status"] != "completed":
    raise SystemExit("Expected completed finance test project")

status, member_project = test(
    "Second member token valid",
    "GET",
    PROJECT_URL,
    HARSHU_TOKEN
)

if status != 200:
    raise SystemExit("Check Harshu token")

if member_project.get("is_creator"):
    raise SystemExit("Use the ordinary member token for Harshu")

print("\nThis script creates temporary test records.")
print("Use only your development/test database.")

if input("Continue? (yes/no): ").strip().lower() != "yes":
    raise SystemExit("Testing cancelled")


# ==================================================
# SECTION 1 - AUTHENTICATION AND PERMISSIONS
# ==================================================

print("\n========== AUTHENTICATION ==========")

test(
    "Community access without token",
    "GET",
    COMMUNITY_URL,
    expected=401
)

test(
    "Project access without token",
    "GET",
    PROJECT_URL,
    expected=401
)

test(
    "Finance access without token",
    "GET",
    PROJECT_URL + "/finance",
    expected=401
)

test(
    "Invalid authentication token",
    "GET",
    COMMUNITY_URL,
    "invalid_token",
    expected=401
)

test(
    "Member cannot add another member",
    "POST",
    COMMUNITY_URL + "/members",
    HARSHU_TOKEN,
    {"email": "test@example.com"},
    expected=403
)

test(
    "Member cannot remove admin",
    "DELETE",
    COMMUNITY_URL + f"/members/{HARISH_UID}",
    HARSHU_TOKEN,
    expected=403
)

test(
    "Admin cannot remove themselves",
    "DELETE",
    COMMUNITY_URL + f"/members/{HARISH_UID}",
    HARISH_TOKEN,
    expected=400
)


# ==================================================
# SECTION 2 - COMMUNITY VALIDATION
# ==================================================

print("\n========== COMMUNITY ==========")

status, community = test(
    "Retrieve community details",
    "GET",
    COMMUNITY_URL,
    HARISH_TOKEN
)

if status == 200 and community.get("invite_code"):

    test(
        "Duplicate community join blocked",
        "POST",
        BASE_URL + "/communities/join",
        HARISH_TOKEN,
        {
            "invite_code": community["invite_code"]
        },
        expected=409
    )

else:

    skip(
        "Duplicate community join",
        "Invite code unavailable in response"
    )

test(
    "Invalid invite code format",
    "POST",
    BASE_URL + "/communities/join",
    HARISH_TOKEN,
    {"invite_code": "ABC"},
    expected=422
)


# ==================================================
# SECTION 3 - RESOURCE EXCHANGE VALIDATION
# ==================================================

print("\n========== RESOURCE EXCHANGE ==========")

test(
    "Zero price resource rejected",
    "POST",
    COMMUNITY_URL + "/resources",
    HARISH_TOKEN,
    {
        "name": "Test Seeds",
        "category": "seeds",
        "description": "Validation test",
        "quantity": 10,
        "unit": "packet",
        "price_per_unit": 0
    },
    expected=422
)

test(
    "Zero quantity resource rejected",
    "POST",
    COMMUNITY_URL + "/resources",
    HARISH_TOKEN,
    {
        "name": "Test Seeds",
        "category": "seeds",
        "description": "Validation test",
        "quantity": 0,
        "unit": "packet",
        "price_per_unit": 10
    },
    expected=422
)

RESOURCE_ID = "hC2cIJi2z4DO3tM851Pb"
REQUEST_ID = "hZkb6e7NlzpMs2XMzMXz"

RESOURCE_URL = (
    COMMUNITY_URL
    + f"/resources/{RESOURCE_ID}/requests"
)

REQUEST_URL = (
    COMMUNITY_URL
    + f"/requests/{REQUEST_ID}"
)

test(
    "Seller cannot request own resource",
    "POST",
    RESOURCE_URL,
    HARISH_TOKEN,
    {"quantity": 1},
    expected=400
)

test(
    "Resource request exceeding stock rejected",
    "POST",
    RESOURCE_URL,
    HARSHU_TOKEN,
    {"quantity": 999999},
    expected=400
)

test(
    "Buyer cannot approve resource request",
    "PATCH",
    REQUEST_URL,
    HARSHU_TOKEN,
    {"status": "accepted"},
    expected=403
)

test(
    "Completed resource sale cannot repeat",
    "PATCH",
    REQUEST_URL,
    HARISH_TOKEN,
    {"status": "completed"},
    expected=400
)


# ==================================================
# SECTION 4 - COMPLETED PROJECT VALIDATION
# ==================================================

print("\n========== PROJECT VALIDATION ==========")

test(
    "Completed project cannot be deleted",
    "DELETE",
    PROJECT_URL,
    HARISH_TOKEN,
    expected=400
)

test(
    "Completed project contribution cannot change",
    "PATCH",
    PROJECT_URL,
    HARISH_TOKEN,
    {
        "action": "set_contribution",
        "crop_name": "tomato",
        "quantity_kg": 10
    },
    expected=400
)

test(
    "Completed project harvest cannot change",
    "PATCH",
    PROJECT_URL,
    HARISH_TOKEN,
    {
        "action": "update_harvest",
        "crop_name": "tomato",
        "quantity_kg": 30
    },
    expected=400
)


# ==================================================
# SECTION 5 - FINANCE EDGE CASES
# ==================================================

print("\n========== FINANCE EDGE CASES ==========")

sale_body = {
    "crop_name": "tomato",
    "quantity_kg": 1,
    "price_per_kg": 60,
    "buyer_name": "Test Buyer",
    "reference_id": str(uuid4())
}

test(
    "Member cannot record collective sale",
    "POST",
    PROJECT_URL + "/transactions",
    HARSHU_TOKEN,
    sale_body,
    expected=403
)

test(
    "New sale blocked after finalization",
    "POST",
    PROJECT_URL + "/transactions",
    HARISH_TOKEN,
    sale_body,
    expected=400
)

test(
    "Member cannot finalize revenue",
    "POST",
    PROJECT_URL + "/settlements",
    HARSHU_TOKEN,
    expected=403
)

test(
    "Duplicate revenue finalization blocked",
    "POST",
    PROJECT_URL + "/settlements",
    HARISH_TOKEN,
    expected=409
)

test(
    "Member cannot confirm settlement",
    "PATCH",
    PROJECT_URL + f"/settlements/{HARSHU_UID}",
    HARSHU_TOKEN,
    {"status": "paid"},
    expected=403
)

test(
    "Duplicate settlement payment blocked",
    "PATCH",
    PROJECT_URL + f"/settlements/{HARISH_UID}",
    HARISH_TOKEN,
    {"status": "paid"},
    expected=409
)


# ==================================================
# SECTION 6 - DUPLICATE SALE PROTECTION
# ==================================================

print("\n========== DUPLICATE SALE ==========")

status, finance = test(
    "Retrieve existing finance records",
    "GET",
    PROJECT_URL + "/finance",
    HARISH_TOKEN
)

if status == 200 and finance.get("sales_history"):

    sale = finance["sales_history"][0]

    duplicate_body = {
        "crop_name": sale["crop_name"],
        "quantity_kg": sale["quantity_kg"],
        "price_per_kg": sale["price_per_kg"],
        "buyer_name": sale["buyer_name"],
        "reference_id": sale["transaction_id"]
    }

    original_revenue = finance["total_revenue"]

    test(
        "Identical sale retry handled safely",
        "POST",
        PROJECT_URL + "/transactions",
        HARISH_TOKEN,
        duplicate_body,
        expected=201
    )

    duplicate_body["quantity_kg"] = 1

    test(
        "Same reference with changed quantity rejected",
        "POST",
        PROJECT_URL + "/transactions",
        HARISH_TOKEN,
        duplicate_body,
        expected=409
    )

    status, updated_finance = test(
        "Verify revenue after duplicate requests",
        "GET",
        PROJECT_URL + "/finance",
        HARISH_TOKEN
    )

    if status == 200:

        check(
            "Duplicate requests did not increase revenue",
            updated_finance["total_revenue"]
            == original_revenue
        )

else:

    skip(
        "Duplicate sale tests",
        "No existing sale records"
    )


# ==================================================
# SECTION 7 - TEMPORARY PROJECT TESTS
# ==================================================

print("\n========== TEMPORARY PROJECT ==========")

today = date.today()

project_body = {
    "name": f"Automated Test {uuid4().hex[:8]}",
    "description": "Temporary validation project",
    "demand_source": "Test Buyer",
    "contribution_deadline": (
        today + timedelta(days=5)
    ).isoformat(),
    "crops": [
        {
            "crop_name": "tomato",
            "target_kg": 50,
            "expected_price_per_kg": 60,
            "delivery_deadline": (
                today + timedelta(days=90)
            ).isoformat()
        }
    ]
}

status, new_project = test(
    "Ordinary member can create project",
    "POST",
    COMMUNITY_URL + "/projects",
    HARSHU_TOKEN,
    project_body,
    expected=201
)

if status in [200, 201] and new_project.get("project_id"):

    TEMP_PID = new_project["project_id"]

    TEMP_URL = (
        COMMUNITY_URL + f"/projects/{TEMP_PID}"
    )

    print("Temporary project:", TEMP_PID)

    status, details = test(
        "Retrieve temporary project",
        "GET",
        TEMP_URL,
        HARSHU_TOKEN
    )

    if status == 200:

        check(
            "Creator is ordinary community member",
            details["created_by"] == HARSHU_UID
        )

        check(
            "All current members automatically included",
            details["participant_count"]
            == len(details["participants"])
            and HARISH_UID in [
                p["uid"] for p in details["participants"]
            ]
            and HARSHU_UID in [
                p["uid"] for p in details["participants"]
            ]
        )

        limit = details["crops"][0]["individual_limit_kg"]

        test(
            "Round 1 individual limit enforced",
            "PATCH",
            TEMP_URL,
            HARISH_TOKEN,
            {
                "action": "set_contribution",
                "crop_name": "tomato",
                "quantity_kg": limit + 1
            },
            expected=400
        )

    test(
        "Round 2 cannot open before deadline",
        "PATCH",
        TEMP_URL,
        HARSHU_TOKEN,
        {"action": "open_round_2"},
        expected=400
    )

    test(
        "Cultivation blocked without commitments",
        "PATCH",
        TEMP_URL,
        HARSHU_TOKEN,
        {"action": "start_cultivation"},
        expected=400
    )

    test(
        "Non-creator cannot delete project",
        "DELETE",
        TEMP_URL,
        HARISH_TOKEN,
        expected=403
    )

    test(
        "Sale blocked before delivery",
        "POST",
        TEMP_URL + "/transactions",
        HARSHU_TOKEN,
        {
            "crop_name": "tomato",
            "quantity_kg": 1,
            "price_per_kg": 60,
            "reference_id": str(uuid4())
        },
        expected=400
    )

    test(
        "Finance finalization blocked before delivery",
        "POST",
        TEMP_URL + "/settlements",
        HARSHU_TOKEN,
        expected=400
    )

    test(
        "Creator can delete unused planning project",
        "DELETE",
        TEMP_URL,
        HARSHU_TOKEN,
        expected=200
    )

    test(
        "Deleted project is inaccessible",
        "GET",
        TEMP_URL,
        HARSHU_TOKEN,
        expected=404
    )

else:

    skip(
        "Temporary project tests",
        "Project creation unsuccessful"
    )


# ==================================================
# SECTION 8 - FINAL FINANCIAL INTEGRITY
# ==================================================

print("\n========== FINAL INTEGRITY ==========")

status, final = test(
    "Retrieve final finance dashboard",
    "GET",
    PROJECT_URL + "/finance",
    HARISH_TOKEN
)

if status == 200:

    check(
        "Project remains completed",
        final["status"] == "completed"
    )

    check(
        "Collective revenue remains 4500",
        final["total_revenue"] == 4500
    )

    check(
        "Total settled amount remains 4500",
        final["total_paid"] == 4500
    )

    check(
        "No pending settlement",
        final["total_unpaid_revenue"] == 0
    )

    check(
        "Member revenue matches collective revenue",
        round(
            sum(
                member["total_revenue"]
                for member in final["member_finance"]
            ),
            2
        ) == final["total_revenue"]
    )


# ==================================================
# DEFERRED TESTS
# ==================================================

print("\n========== DEFERRED TESTS ==========")

skip(
    "Successful Round 2 allocation",
    "Requires expired contribution deadline test fixture"
)

skip(
    "Target revision and production shortfall",
    "Requires separate cultivating project"
)

skip(
    "Active-project member removal protection",
    "Backend safeguard not implemented yet"
)

skip(
    "Consumer and non-member access",
    "Requires additional user tokens"
)

skip(
    "Overselling before finance finalization",
    "Requires unfinalized fulfilled project"
)


# ==================================================
# FINAL TEST REPORT
# ==================================================

print("\n" + "=" * 50)
print("GREENNOVA AUTOMATED TEST REPORT")
print("=" * 50)

print("Passed :", len(passed))
print("Failed :", len(failed))
print("Skipped:", len(skipped))

total = len(passed) + len(failed)

if total:

    print(
        "Pass Rate:",
        round(len(passed) / total * 100, 2),
        "%"
    )

if failed:

    print("\nFAILED TESTS:")

    for name in failed:
        print("-", name)

if skipped:

    print("\nPENDING TESTS:")

    for name in skipped:
        print("-", name)

if not failed:

    print("\nALL EXECUTED TESTS PASSED!")

else:

    print("\nSOME TESTS REQUIRE ATTENTION")

print("=" * 50)

raise SystemExit(1 if failed else 0)
