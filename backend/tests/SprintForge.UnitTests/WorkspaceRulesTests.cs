using SprintForge.Domain;
namespace SprintForge.UnitTests;

public class WorkspaceRulesTests
{
    private static Workspace Board()
    {
        var w = new Workspace { Members = [new Member { UserId = "alice", Role = "Owner" }, new Member { UserId = "bob" }] };
        foreach (var id in new[] { "a", "b", "c" }) { w.Board.Tasks.Add(new WorkTask { Id = id }); w.Board.Columns[0].TaskIds.Add(id); }
        return w;
    }
    [Fact]
    public void Move_reorders_after_removal_without_duplicates()
    {
        var w = Board(); w.Move("a", "Backlog", 2);
        Assert.Equal(new[] { "b", "c", "a" }, w.Board.Columns[0].TaskIds); w.ValidateBoard();
        w.Move("b", "InProgress", 0); Assert.Equal("InProgress", w.Task("b").Status); w.ValidateBoard();
    }
    [Theory]
    [InlineData("Invalid", 0)]
    [InlineData("Backlog", -1)]
    [InlineData("Backlog", 3)]
    [InlineData("Done", 1)]
    public void Invalid_move_does_not_change_order(string status, int index)
    {
        var w = Board(); Assert.Throws<DomainError>(() => w.Move("a", status, index)); Assert.Equal(new[] { "a", "b", "c" }, w.Board.Columns[0].TaskIds);
    }
    [Fact]
    public void Archived_tasks_are_removed_from_order_and_cannot_be_edited()
    {
        var w = Board(); w.ArchiveTask("a"); w.ValidateBoard(); Assert.Throws<DomainError>(() => w.Task("a")); Assert.True(w.Board.Tasks[0].Archived);
    }
    [Fact]
    public void Completion_snapshots_metrics_and_keeps_unfinished_status()
    {
        var w = Board(); var sprint = new Sprint { Id = "s", State = "Active" }; w.Sprints.Add(sprint);
        foreach (var t in w.Board.Tasks) t.SprintId = "s";
        w.Move("a", "Done", 0); w.Move("b", "InProgress", 0); w.CompleteSprint("s");
        Assert.Equal(3, sprint.TotalCount); Assert.Equal(1, sprint.CompletedCount); Assert.Null(w.Task("b").SprintId); Assert.Equal("InProgress", w.Task("b").Status); Assert.Equal("s", w.Task("a").SprintId);
        w.Move("a", "Review", 0); Assert.Equal(1, sprint.CompletedCount); Assert.Throws<DomainError>(() => w.CompleteSprint("s"));
    }
    [Fact]
    public void Only_one_sprint_may_be_active()
    {
        var w = Board(); w.Sprints.Add(new Sprint { Id = "a" }); w.Sprints.Add(new Sprint { Id = "b" }); w.StartSprint("a"); Assert.Throws<DomainError>(() => w.StartSprint("b"));
    }
    [Theory]
    [InlineData("Viewer", false)]
    [InlineData("Member", true)]
    [InlineData("Admin", true)]
    [InlineData("Owner", true)]
    public void Task_permission_matrix(string role, bool allowed)
    {
        if (allowed) Rules.Allow(role, "Owner", "Admin", "Member"); else Assert.Equal(403, Assert.Throws<DomainError>(() => Rules.Allow(role, "Owner", "Admin", "Member")).Status);
    }
    [Fact]
    public void Notification_recipients_are_current_unique_members_and_exclude_actor()
    {
        var w = Board(); w.Notify("alice", ["alice", "bob", "bob", "removed"], "task.commented", "a"); Assert.Single(w.Notifications); Assert.Equal("bob", w.Notifications[0].RecipientId);
    }
    [Fact]
    public void Histories_are_bounded()
    {
        var w = Board(); for (var i = 0; i < 520; i++) { w.Event("alice", "test", i.ToString()); w.Notify("alice", ["bob"], "task.assigned", "a"); }
        Assert.Equal(500, w.Activity.Count); Assert.Equal("20", w.Activity[0].Summary); Assert.Equal(500, w.Notifications.Count);
    }
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Empty_text_is_rejected(string? value) => Assert.Throws<DomainError>(() => Rules.Text(value, 80, "Name"));
    [Fact]
    public void Corrupt_order_is_rejected()
    {
        var w = Board(); w.Board.Columns[1].TaskIds.Add("a"); Assert.Throws<DomainError>(w.ValidateBoard);
    }
}
