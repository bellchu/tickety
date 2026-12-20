package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"
	"time"
)

type Snapshot struct {
	AsOf             time.Time `json:"as_of"`
	Limit            *int      `json:"limit"`
	TerminalStatuses []string  `json:"terminal_statuses"`
	Tickets          []Ticket  `json:"tickets"`
}

type Ticket struct {
	ID                string     `json:"id"`
	UpdatedAt         time.Time  `json:"updated_at"`
	CreatedAt         time.Time  `json:"created_at"`
	ExternalCreatedAt *time.Time `json:"external_created_at"`
	BackfilledAt      *time.Time `json:"escalation_risk_backfilled_at"`
	HasReasoning      *bool      `json:"has_ai_reasoning"`
	Status            string     `json:"status"`
	WorkflowStatus    string     `json:"workflow_status"`
	ExternalStatus    string     `json:"external_status"`
	SLAPausedAt       *time.Time `json:"sla_paused_at"`
	Priority          string     `json:"priority"`
	Complexity        int32      `json:"complexity"`
	Sentiment         string     `json:"sentiment"`
	Mood              string     `json:"mood"`
}

type Update struct {
	ID           string    `json:"id"`
	Risk         int       `json:"escalation_risk"`
	BackfilledAt time.Time `json:"escalation_risk_backfilled_at"`
}

func (s Snapshot) backfill() ([]Update, error) {
	if s.AsOf.IsZero() || s.Tickets == nil {
		return nil, errors.New("as_of and tickets are required")
	}
	limit := 25
	if s.Limit != nil {
		limit = max(1, min(100, *s.Limit))
	}
	policy := newPolicy(s.TerminalStatuses)
	seen := make(map[string]bool)
	pending := make([]Ticket, 0)
	for i, t := range s.Tickets {
		if strings.TrimSpace(t.ID) == "" || t.UpdatedAt.IsZero() || t.HasReasoning == nil {
			return nil, fmt.Errorf("ticket %d requires id, updated_at and has_ai_reasoning", i)
		}
		if seen[t.ID] {
			return nil, fmt.Errorf("duplicate id at ticket %d", i)
		}
		seen[t.ID] = true
		if *t.HasReasoning && t.BackfilledAt == nil && !policy.terminal[statusKey(t.Status)] {
			pending = append(pending, t)
		}
	}
	sort.Slice(pending, func(i, j int) bool {
		a, b := pending[i], pending[j]
		if a.UpdatedAt.Equal(b.UpdatedAt) {
			return a.ID < b.ID
		}
		return a.UpdatedAt.Before(b.UpdatedAt)
	})
	page := pending[:min(limit, len(pending))]
	updates := make([]Update, 0, len(page))
	for _, t := range page {
		updates = append(updates, Update{ID: t.ID, Risk: policy.risk(t, s.AsOf), BackfilledAt: s.AsOf.UTC()})
	}
	return updates, nil
}

func (s Snapshot) score() (map[string]int, error) {
	if s.AsOf.IsZero() || s.Tickets == nil {
		return nil, errors.New("as_of and tickets are required")
	}
	policy := newPolicy(s.TerminalStatuses)
	scores := make(map[string]int, len(s.Tickets))
	for i, t := range s.Tickets {
		if _, duplicate := scores[t.ID]; duplicate || strings.TrimSpace(t.ID) == "" || policy.terminal[statusKey(t.Status)] {
			return nil, fmt.Errorf("invalid active ticket at index %d", i)
		}
		scores[t.ID] = policy.risk(t, s.AsOf)
	}
	return scores, nil
}

func run(input io.Reader, output io.Writer, mode string) error {
	const maxBytes = 8 << 20
	data, err := io.ReadAll(io.LimitReader(input, maxBytes+1))
	if err != nil {
		return err
	}
	if len(data) > maxBytes {
		return errors.New("snapshot exceeds 8 MiB")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	var snapshot Snapshot
	if decoder.Decode(&snapshot) != nil || decoder.Decode(new(any)) != io.EOF {
		return errors.New("expected one valid ticket snapshot with RFC 3339 timestamps")
	}
	if mode == "score" {
		scores, err := snapshot.score()
		if err != nil {
			return err
		}
		return json.NewEncoder(output).Encode(scores)
	}
	updates, err := snapshot.backfill()
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(updates)
}

func main() {
	mode := "backfill"
	if len(os.Args) == 2 && os.Args[1] == "score" {
		mode = "score"
	} else if len(os.Args) != 1 {
		fmt.Fprintln(os.Stderr, "usage: tickety-risk [score]")
		os.Exit(2)
	}
	if err := run(os.Stdin, os.Stdout, mode); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
