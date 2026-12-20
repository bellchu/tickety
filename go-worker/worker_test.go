package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
	"testing/quick"
	"time"
)

func TestExample(t *testing.T) {
	input, err := os.Open("example.json")
	if err != nil {
		t.Fatal(err)
	}
	defer input.Close()
	var output bytes.Buffer
	if err := run(input, &output, "backfill"); err != nil {
		t.Fatal(err)
	}
	var updates []Update
	if err := json.Unmarshal(output.Bytes(), &updates); err != nil {
		t.Fatal(err)
	}
	if len(updates) != 1 || updates[0].ID != "INC-42" || updates[0].Risk != 68 || updates[0].BackfilledAt.Format(time.RFC3339) != "2026-12-01T12:00:00Z" {
		t.Fatalf("unexpected updates %v", updates)
	}
}

func TestInvalidBatchIsAtomic(t *testing.T) {
	const row = `{"id":"one","updated_at":"2026-01-01T00:00:00Z","has_ai_reasoning":true}`
	const prefix = `{"as_of":"2026-01-01T00:00:00Z","tickets":[` + row
	for _, input := range []string{prefix + "," + row + "]}", prefix + ",{}]}", prefix + "]}{}", prefix + `],"extra":1}`, strings.Repeat(" ", 8<<20+1), `{"tickets":[]}`, `null`} {
		var output bytes.Buffer
		if run(strings.NewReader(input), &output, "backfill") == nil || output.Len() != 0 {
			t.Fatal("invalid batch must produce no output")
		}
	}
}

func TestAgeThresholdsAndPauses(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	p := newPolicy([]string{"Done"})
	for _, tc := range []struct {
		age  time.Duration
		want int
	}{
		{-time.Hour, 34}, {2 * time.Hour, 34}, {2*time.Hour + time.Second, 42}, {4 * time.Hour, 42}, {4*time.Hour + time.Second, 49},
	} {
		start := now.Add(-tc.age)
		ticket := Ticket{Priority: "P1", CreatedAt: now, ExternalCreatedAt: &start}
		if got := p.risk(ticket, now); got != tc.want {
			t.Errorf("age %v got %d want %d", tc.age, got, tc.want)
		}
	}
	for _, ticket := range []Ticket{{Status: "Pending"}, {WorkflowStatus: " ON_hold "}, {ExternalStatus: "on-hold"}, {ExternalStatus: "done"}, {SLAPausedAt: &now}} {
		ticket.CreatedAt = now.Add(-100 * time.Hour)
		if got := p.risk(ticket, now); got != 19 {
			t.Errorf("paused ticket scored %d", got)
		}
	}
}

func TestBoundedPages(t *testing.T) {
	now := time.Now().UTC()
	yes, no := true, false
	snapshot := Snapshot{AsOf: now, TerminalStatuses: []string{"K"}}
	for i := 101; i >= 0; i-- {
		snapshot.Tickets = append(snapshot.Tickets, Ticket{ID: fmt.Sprintf("%03d", i), UpdatedAt: now, HasReasoning: &yes})
	}
	for _, ticket := range []Ticket{
		{ID: "closed", Status: " CLOSED ", HasReasoning: &yes},
		{ID: "configured", Status: "k", HasReasoning: &yes},
		{ID: "active", Status: "K", HasReasoning: &yes},
		{ID: "missing", HasReasoning: &no},
		{ID: "scored", HasReasoning: &yes, BackfilledAt: &now},
	} {
		ticket.UpdatedAt = now.Add(-time.Hour)
		snapshot.Tickets = append(snapshot.Tickets, ticket)
	}
	small, large := 0, 200
	for _, tc := range []struct {
		limit *int
		want  int
	}{{nil, 25}, {&small, 1}, {&large, 100}} {
		snapshot.Limit = tc.limit
		updates, err := snapshot.backfill()
		if err != nil || len(updates) != tc.want || updates[0].ID != "active" {
			t.Fatalf("unexpected page %v %v", updates, err)
		}
		for i, u := range updates[1:] {
			if u.ID != fmt.Sprintf("%03d", i) {
				t.Fatalf("out of order %v", u)
			}
		}
	}
}

func TestRiskBoundsAndMonotonicAge(t *testing.T) {
	p := newPolicy(nil)
	now := time.Now()
	err := quick.Check(func(complexity int32, hours uint16, priority uint8) bool {
		ticket := Ticket{Complexity: complexity, Priority: fmt.Sprintf("P%d", priority%4), CreatedAt: now.Add(-time.Duration(hours) * time.Hour)}
		first := p.risk(ticket, now)
		later := p.risk(ticket, now.Add(time.Hour))
		return 0 <= first && first <= later && later <= 100
	}, &quick.Config{MaxCount: 1000})
	if err != nil {
		t.Fatal(err)
	}
}

func TestScoreActiveWithoutTriage(t *testing.T) {
	for _, tc := range []struct {
		tickets string
		want    string
	}{
		{`[]`, "{}"},
		{`[{"id":"one","priority":"P2"}]`, `{"one":26}`},
		{`[{"id":"one","status":"Closed"}]`, ""},
		{`[{"id":"one"},{"id":"one"}]`, ""},
	} {
		input := strings.NewReader(`{"as_of":"2026-01-01T00:00:00Z","tickets":` + tc.tickets + `}`)
		var output bytes.Buffer
		err := run(input, &output, "score")
		if (err != nil) != (tc.want == "") || strings.TrimSpace(output.String()) != tc.want {
			t.Fatalf("score %s returned %q %v", tc.tickets, output.String(), err)
		}
	}
}
