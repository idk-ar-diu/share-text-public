from __future__ import annotations


HOST_CODE = "test-room-create-key"
ADMIN_KEY = "test-admin-key"
PASSCODE = "K7M9Q2RA"


def test_create_room_requires_host_code(client):
    response = client.post(
        "/api/rooms",
        json={"name": "Planning", "passcode": PASSCODE},
    )
    assert response.status_code == 403


def test_create_room_rejects_invalid_host_code(client):
    response = client.post(
        "/api/rooms",
        json={"name": "Planning", "passcode": PASSCODE, "hostCode": "wrong-key"},
    )
    assert response.status_code == 403


def test_create_room_requires_valid_passcode(client):
    response = client.post(
        "/api/rooms",
        json={"name": "Planning", "passcode": "12", "hostCode": HOST_CODE},
    )
    assert response.status_code == 422

    response = client.post(
        "/api/rooms",
        json={"name": "Planning", "passcode": "K7M9 Q2R", "hostCode": HOST_CODE},
    )
    assert response.status_code == 422


def test_create_room_and_join(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Daily Notes", "passcode": PASSCODE, "hostCode": HOST_CODE, "isPublic": True},
    )
    assert create_response.status_code == 201
    room = create_response.json()["room"]
    assert room["roomCode"]
    assert room["isPublic"] is True
    assert create_response.json()["ownerKey"]

    join_response = client.post(
        f"/api/rooms/{room['roomCode']}/join",
        json={"passcode": PASSCODE, "nickname": "Charlie"},
    )
    assert join_response.status_code == 200
    payload = join_response.json()
    assert payload["roomCode"] == room["roomCode"]
    assert payload["roomName"] == "Daily Notes"
    assert payload["sessionToken"]
    assert payload["wsUrl"] == "ws://testserver/ws/rooms"


def test_can_create_private_room_and_toggle_visibility(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Private Notes", "passcode": PASSCODE, "hostCode": HOST_CODE, "isPublic": False},
    )
    payload = create_response.json()
    room = payload["room"]
    owner_key = payload["ownerKey"]
    assert room["isPublic"] is False

    list_response = client.get("/api/rooms?scope=active")
    assert all(item["roomCode"] != room["roomCode"] for item in list_response.json())

    owner_response = client.post(f"/api/rooms/{room['roomCode']}/owner", json={"ownerKey": owner_key})
    assert owner_response.status_code == 200
    assert owner_response.json()["passcode"] == PASSCODE
    assert owner_response.json()["isPublic"] is False

    toggle_response = client.patch(
        f"/api/rooms/{room['roomCode']}/visibility",
        json={"ownerKey": owner_key, "isPublic": True},
    )
    assert toggle_response.status_code == 200
    assert toggle_response.json()["isPublic"] is True

    list_response = client.get("/api/rooms?scope=active")
    assert any(item["roomCode"] == room["roomCode"] for item in list_response.json())


def test_owner_endpoints_reject_wrong_key(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Owner Notes", "passcode": PASSCODE, "hostCode": HOST_CODE},
    )
    room_code = create_response.json()["room"]["roomCode"]

    owner_response = client.post(f"/api/rooms/{room_code}/owner", json={"ownerKey": "wrong"})
    assert owner_response.status_code == 403

    pin_response = client.post(f"/api/rooms/{room_code}/one-time-pin", json={"ownerKey": "wrong"})
    assert pin_response.status_code == 403


def test_admin_can_list_private_rooms_and_join_without_passcode(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Admin Notes", "passcode": PASSCODE, "hostCode": HOST_CODE, "isPublic": False},
    )
    room = create_response.json()["room"]

    admin_rooms_response = client.post("/api/admin/rooms", json={"adminKey": ADMIN_KEY})
    assert admin_rooms_response.status_code == 200
    assert any(item["roomCode"] == room["roomCode"] for item in admin_rooms_response.json())

    admin_join_response = client.post(
        f"/api/admin/rooms/{room['roomCode']}/join",
        json={"adminKey": ADMIN_KEY, "nickname": "Admin"},
    )
    assert admin_join_response.status_code == 200
    assert admin_join_response.json()["roomCode"] == room["roomCode"]
    assert admin_join_response.json()["sessionToken"]


def test_admin_can_delete_room(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Delete Me", "passcode": PASSCODE, "hostCode": HOST_CODE},
    )
    room_code = create_response.json()["room"]["roomCode"]

    delete_response = client.post(f"/api/admin/rooms/{room_code}/delete", json={"adminKey": ADMIN_KEY})
    assert delete_response.status_code == 204

    get_response = client.get(f"/api/rooms/{room_code}")
    assert get_response.status_code == 404

    wrong_key_response = client.post(f"/api/admin/rooms/{room_code}/delete", json={"adminKey": "wrong"})
    assert wrong_key_response.status_code == 403


def test_one_time_pin_joins_once(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "One Time Notes", "passcode": PASSCODE, "hostCode": HOST_CODE},
    )
    payload = create_response.json()
    room_code = payload["room"]["roomCode"]
    owner_key = payload["ownerKey"]

    pin_response = client.post(f"/api/rooms/{room_code}/one-time-pin", json={"ownerKey": owner_key})
    assert pin_response.status_code == 200
    one_time_pin = pin_response.json()["oneTimePin"]
    assert len(one_time_pin) == 6

    join_response = client.post(
        f"/api/rooms/{room_code}/join",
        json={"oneTimePin": one_time_pin, "nickname": "Guest"},
    )
    assert join_response.status_code == 200

    reused_response = client.post(
        f"/api/rooms/{room_code}/join",
        json={"oneTimePin": one_time_pin, "nickname": "Guest"},
    )
    assert reused_response.status_code == 401


def test_join_rejects_incorrect_passcode(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Secure Notes", "passcode": PASSCODE, "hostCode": HOST_CODE},
    )
    room_code = create_response.json()["room"]["roomCode"]

    join_response = client.post(
        f"/api/rooms/{room_code}/join",
        json={"passcode": "WRONG123", "nickname": "Guest"},
    )
    assert join_response.status_code == 401


def test_join_blocks_repeated_incorrect_passcodes(client):
    create_response = client.post(
        "/api/rooms",
        json={"name": "Lockout Notes", "passcode": PASSCODE, "hostCode": HOST_CODE},
    )
    room_code = create_response.json()["room"]["roomCode"]

    for _ in range(5):
        response = client.post(
            f"/api/rooms/{room_code}/join",
            json={"passcode": "WRONG123", "nickname": "Guest"},
        )
        assert response.status_code == 401

    blocked_response = client.post(
        f"/api/rooms/{room_code}/join",
        json={"passcode": PASSCODE, "nickname": "Guest"},
    )
    assert blocked_response.status_code == 429


def test_room_list_shows_most_recent_activity(client):
    first_room = client.post(
        "/api/rooms", json={"name": "First", "passcode": PASSCODE, "hostCode": HOST_CODE}
    ).json()["room"]
    second_room = client.post(
        "/api/rooms", json={"name": "Second", "passcode": "Q8W7E6R5", "hostCode": HOST_CODE}
    ).json()["room"]

    client.post(
        f"/api/rooms/{first_room['roomCode']}/join",
        json={"passcode": PASSCODE, "nickname": "Alex"},
    )

    list_response = client.get("/api/rooms?scope=active")
    assert list_response.status_code == 200
    rooms = list_response.json()
    assert rooms[0]["roomCode"] == first_room["roomCode"]
    assert any(room["roomCode"] == second_room["roomCode"] for room in rooms)


def test_cors_preflight_allows_localhost_alternate_port(client):
    response = client.options(
        "/api/rooms?scope=active",
        headers={
            "Origin": "http://localhost:3001",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3001"
