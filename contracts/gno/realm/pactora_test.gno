package pactora

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

const buyerTest address = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
const supplierTest address = "g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj"
const outsiderTest address = "g1zzqd6phlfx0a809vhmykg5c6m44ap9756s7cjj"

func TestPurchaseLifecycle(cur realm, t *testing.T) {
	deadline := time.Now().Unix() + 300
	buyer := buyerTest.String() + "_" + strings.Repeat("a", 32)
	supplier := supplierTest.String() + "_" + strings.Repeat("b", 32)
	po := buyer + "_" + strings.Repeat("c", 32)
	receipt := strings.Repeat("d", 32)
	c := strings.Repeat("e", 32)
	v1 := strings.Repeat("1", 64)
	v2 := strings.Repeat("2", 64)
	proof := strings.Repeat("3", 64)
	type step struct {
		signer                   address
		kind, org, target, ref   string
		rev                      int
		digest, option, rejected string
	}
	steps := []step{
		{outsiderTest, "register", buyer, "", "", 0, "", "buyer", "invalid organization ownership"},
		{buyerTest, "register", buyer, "", "", 0, "", "buyer", ""},
		{supplierTest, "register", supplier, po, "", 0, "", "supplier", ""},
		{outsiderTest, "create", buyer, po, supplier, 0, v1, "", "wallet permission denied"},
		{buyerTest, "create", buyer, po, supplier, 0, "private", "", "invalid commitment"},
		{buyerTest, "create", buyer, po, supplier, 0, v1, "", ""},
		{outsiderTest, "accept", supplier, po, "", 1, "", "", "wallet permission denied"},
		{supplierTest, "accept", supplier, po, "", 1, "", "", ""},
		{supplierTest, "accept", supplier, po, "", 2, "", "", "offer cannot be decided"},
		{buyerTest, "amend", buyer, po, "", 2, v2, "", ""},
		{buyerTest, "accept_amendment", buyer, po, "", 3, v2, "", "counterparty amendment decision required"},
		{supplierTest, "accept_amendment", supplier, po, "", 2, v2, "", "stale purchase revision"},
		{supplierTest, "accept_amendment", supplier, po, "", 3, v1, "", "counterparty amendment decision required"},
		{supplierTest, "accept_amendment", supplier, po, "", 3, v2, "", ""},
		{buyerTest, "set_wallet", buyer, outsiderTest.String(), "", 1, "", "receiver", ""},
		{outsiderTest, "receive", buyer, po, receipt, 4, proof, "", ""},
		{buyerTest, "set_wallet", buyer, outsiderTest.String(), "", 2, "", "none", ""},
		{outsiderTest, "receive", buyer, po, strings.Repeat("f", 32), 5, proof, "", "wallet permission denied"},
		{buyerTest, "close_propose", buyer, po, "", 5, proof, "waive", "receipts must be acknowledged"},
		{supplierTest, "ack_receipt", supplier, po, receipt, 5, proof, "", ""},
		{buyerTest, "amend", buyer, po, "", 6, v2, "", "invalid amendment"},
		{buyerTest, "raise", buyer, po, c, 6, proof, "", ""},
		{buyerTest, "respond", buyer, po, c, 7, proof, "", "counterparty response required"},
		{supplierTest, "respond", supplier, po, c, 7, proof, "", ""},
		{supplierTest, "resolve_propose", supplier, po, c, 8, v1, "partial", ""},
		{buyerTest, "resolve_accept", buyer, po, c, 9, v1, "", ""},
		{buyerTest, "close_propose", buyer, po, "", 10, proof, "waive", "outstanding discrepancies or invalid closure"},
		{supplierTest, "resolve_propose", supplier, po, c, 10, v2, "final", ""},
		{supplierTest, "resolve_accept", supplier, po, c, 11, v2, "", "counterparty resolution decision required"},
		{buyerTest, "resolve_accept", buyer, po, c, 11, v2, "", ""},
		{buyerTest, "close_propose", buyer, po, "", 12, proof, "waive", ""},
		{supplierTest, "close_accept", supplier, po, "", 13, proof, "", ""},
		{buyerTest, "raise", buyer, po, strings.Repeat("f", 32), 14, proof, "", "purchase is final"},
	}
	for i, step := range steps {
		op := fmt.Sprintf("%032x", i+1)
		testing.SetRealm(testing.NewUserRealm(step.signer))
		if step.rejected == "" {
			Apply(cross(cur), op, step.kind, step.org, step.target, step.ref, step.rev, step.digest, step.option, deadline)
			if Proof(step.signer.String(), op) == "" {
				t.Fatalf("missing %s operation proof", step.kind)
			}
		} else {
			result := revive(func() {
				Apply(cross(cur), op, step.kind, step.org, step.target, step.ref, step.rev, step.digest, step.option, deadline)
			})
			if fmt.Sprint(result) != step.rejected {
				t.Fatalf("step %d %s: got %v, want %s", i, step.kind, result, step.rejected)
			}
			if Proof(step.signer.String(), op) != "" {
				t.Fatalf("rejected %s left a proof", step.kind)
			}
		}
	}
	if Snapshot(po) != "COMPLETED|14|2|"+v2+"|0|0" || Version(po, 1) != v1 || Version(po, 2) != v2 {
		t.Fatalf("unexpected snapshot: %s", Snapshot(po))
	}
	testing.SetRealm(testing.NewUserRealm(buyerTest))
	result := revive(func() { Apply(cross(cur), fmt.Sprintf("%032x", 6), "create", buyer, po, supplier, 0, v1, "", deadline) })
	if fmt.Sprint(result) != "duplicate operation" {
		t.Fatalf("replay not rejected: %v", result)
	}
}

func TestOwnerRecoveryAndExpiry(cur realm, t *testing.T) {
	key := buyerTest.String() + "_" + strings.Repeat("7", 32)
	now := time.Now().Unix()
	deadline := now + 300
	testing.SetRealm(testing.NewUserRealm(buyerTest))
	Apply(cross(cur), strings.Repeat("f", 32), "register", key, "", "", 0, "", "both", deadline)
	result := revive(func() {
		Apply(cross(cur), strings.Repeat("e", 32), "set_recovery", key, outsiderTest.String(), "", 1, "", "", now)
	})
	if fmt.Sprint(result) != "operation deadline elapsed or too far ahead" {
		t.Fatalf("expired request accepted: %v", result)
	}
	Apply(cross(cur), strings.Repeat("d", 32), "propose_owner", key, supplierTest.String(), "", 1, "", "", deadline)
	Apply(cross(cur), strings.Repeat("c", 32), "set_recovery", key, outsiderTest.String(), "", 2, "", "", deadline)
	testing.SetRealm(testing.NewUserRealm(supplierTest))
	result = revive(func() { Apply(cross(cur), strings.Repeat("b", 32), "recover_owner", key, "", "", 3, "", "", deadline) })
	if fmt.Sprint(result) != "designated owner wallet required" {
		t.Fatalf("unapproved recovery: %v", result)
	}
	testing.SetRealm(testing.NewUserRealm(outsiderTest))
	Apply(cross(cur), strings.Repeat("a", 32), "recover_owner", key, "", "", 3, "", "", deadline)
	if WalletRole(key, buyerTest.String()) != "" || WalletRole(key, outsiderTest.String()) != "owner" {
		t.Fatal("old owner still authorised or recovery wallet not promoted")
	}
	testing.SetRealm(testing.NewUserRealm(supplierTest))
	result = revive(func() { Apply(cross(cur), strings.Repeat("9", 32), "accept_owner", key, "", "", 4, "", "", deadline) })
	if fmt.Sprint(result) != "designated owner wallet required" {
		t.Fatalf("stale nomination was not cleared: %v", result)
	}
}

func TestRejectionCancellationAndReceiptContest(cur realm, t *testing.T) {
	b := buyerTest.String() + "_" + strings.Repeat("4", 32)
	s := supplierTest.String() + "_" + strings.Repeat("5", 32)
	u := outsiderTest.String() + "_" + strings.Repeat("6", 32)
	a, c, p := b+"_"+strings.Repeat("1", 32), b+"_"+strings.Repeat("2", 32), b+"_"+strings.Repeat("3", 32)
	r, d := strings.Repeat("a", 32), strings.Repeat("b", 32)
	h := strings.Repeat("c", 64)
	deadline := time.Now().Unix() + 300
	type step struct {
		actor                  address
		kind, org, target, ref string
		rev                    int
		digest, option, fail   string
	}
	steps := []step{
		{buyerTest, "register", b, "", "", 0, "", "buyer", ""},
		{supplierTest, "register", s, "", "", 0, "", "supplier", ""},
		{outsiderTest, "register", u, "", "", 0, "", "supplier", ""},
		{buyerTest, "create", b, a, s, 0, h, "", ""},
		{outsiderTest, "accept", u, a, "", 1, "", "", "not a purchase party"},
		{buyerTest, "amend", b, a, "", 1, h, "", ""},
		{supplierTest, "reject_amendment", s, a, "", 2, h, "", ""},
		{supplierTest, "decline", s, a, "", 3, "", "", ""},
		{buyerTest, "create", b, c, s, 0, h, "", ""},
		{supplierTest, "accept", s, c, "", 1, "", "", ""},
		{buyerTest, "cancel_propose", b, c, "", 2, h, "", ""},
		{supplierTest, "cancel_reject", s, c, "", 3, h, "", ""},
		{buyerTest, "cancel_propose", b, c, "", 4, h, "", ""},
		{supplierTest, "cancel_accept", s, c, "", 5, h, "", ""},
		{buyerTest, "create", b, p, s, 0, h, "", ""},
		{supplierTest, "accept", s, p, "", 1, "", "", ""},
		{buyerTest, "receive", b, p, r, 2, h, "", ""},
		{supplierTest, "contest_receipt", s, p, d, 3, h, r, ""},
		{supplierTest, "ack_receipt", s, p, r, 4, h, "", "invalid receipt acknowledgement"},
		{buyerTest, "respond", b, p, d, 4, h, "", ""},
		{buyerTest, "resolve_propose", b, p, d, 5, h, "final", ""},
		{supplierTest, "resolve_reject", s, p, d, 6, h, "", ""},
		{supplierTest, "resolve_propose", s, p, d, 7, h, "final", ""},
		{buyerTest, "resolve_accept", b, p, d, 8, h, "", ""},
		{buyerTest, "close_propose", b, p, "", 9, h, "complete", ""},
		{supplierTest, "close_accept", s, p, "", 10, h, "", ""},
		{supplierTest, "set_wallet", s, outsiderTest.String(), "", 1, "", "supplier_admin", ""},
		{outsiderTest, "set_wallet", s, buyerTest.String(), "", 2, "", "admin", "wallet management permission denied"},
		{outsiderTest, "set_wallet", s, buyerTest.String(), "", 2, "", "supplier_operator", ""},
		{supplierTest, "propose_owner", s, outsiderTest.String(), "", 3, "", "", ""},
		{outsiderTest, "accept_owner", s, "", "", 4, "", "", ""},
	}
	for n, v := range steps {
		op := fmt.Sprintf("%032x", n+100)
		testing.SetRealm(testing.NewUserRealm(v.actor))
		if v.fail == "" {
			Apply(cross(cur), op, v.kind, v.org, v.target, v.ref, v.rev, v.digest, v.option, deadline)
		} else {
			got := revive(func() { Apply(cross(cur), op, v.kind, v.org, v.target, v.ref, v.rev, v.digest, v.option, deadline) })
			if fmt.Sprint(got) != v.fail {
				t.Fatalf("%s: %v instead of %s", v.kind, got, v.fail)
			}
		}
	}
	if !strings.HasPrefix(Snapshot(a), "DECLINED|4|1|") || !strings.HasPrefix(Snapshot(c), "CANCELLED|6|1|") || Snapshot(p) != "COMPLETED|11|1|"+h+"|0|0" {
		t.Fatalf("unexpected terminal snapshots: %s / %s / %s", Snapshot(a), Snapshot(c), Snapshot(p))
	}
	if WalletRole(s, supplierTest.String()) != "" || WalletRole(s, outsiderTest.String()) != "owner" || WalletRole(s, buyerTest.String()) != "supplier_operator" {
		t.Fatal("owner transfer or delegated authority disagrees")
	}
}
