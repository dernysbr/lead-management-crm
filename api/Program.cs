using System.Net.Mail;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("Crm")
    ?? throw new InvalidOperationException("ConnectionStrings:Crm is required.");
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connectionString));
var app = builder.Build();
var data = app.Services.GetRequiredService<NpgsqlDataSource>();

await using (var setup = data.CreateCommand("""
    CREATE TABLE IF NOT EXISTS leads (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL UNIQUE,
        message text NOT NULL,
        status text NOT NULL CHECK (status IN ('new','contacted','qualified','closed')),
        owner text,
        version integer NOT NULL DEFAULT 1,
        created_at timestamptz NOT NULL DEFAULT now()
    );
    """))
{
    await setup.ExecuteNonQueryAsync();
}

app.MapGet("/api/health", async (CancellationToken ct) =>
{
    await using var query = data.CreateCommand("SELECT 1");
    await query.ExecuteScalarAsync(ct);
    return Results.Ok(new { status = "ok" });
});

app.MapGet("/api/leads", async (CancellationToken ct) =>
{
    await using var query = data.CreateCommand(
        "SELECT id,name,email,message,status,owner,version,created_at FROM leads ORDER BY created_at DESC,id LIMIT 200");
    await using var reader = await query.ExecuteReaderAsync(ct);
    var leads = new List<Lead>();
    while (await reader.ReadAsync(ct)) leads.Add(ReadLead(reader));
    return Results.Ok(leads);
});

app.MapPost("/api/leads", async Task<IResult> (NewLead input, CancellationToken ct) =>
{
    var name = input.Name?.Trim() ?? "";
    var email = input.Email?.Trim().ToLowerInvariant() ?? "";
    var message = input.Message?.Trim() ?? "";
    if (name.Length is < 2 or > 100 || email.Length > 254 ||
        !MailAddress.TryCreate(email, out var address) || address.Address != email ||
        message.Length is < 5 or > 2000)
        return Results.Problem("Provide a name, a valid email, and a message of 5–2,000 characters.",
            statusCode: 400);

    await using var query = data.CreateCommand("""
        INSERT INTO leads (id,name,email,message,status) VALUES ($1,$2,$3,$4,'new')
        ON CONFLICT (email) DO NOTHING
        RETURNING id,name,email,message,status,owner,version,created_at
        """);
    query.Parameters.AddWithValue(Guid.NewGuid());
    query.Parameters.AddWithValue(name);
    query.Parameters.AddWithValue(email);
    query.Parameters.AddWithValue(message);
    await using var reader = await query.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
        return Results.Problem("A lead already exists for this email.", statusCode: 409);
    var lead = ReadLead(reader);
    return Results.Created($"/api/leads/{lead.Id}", lead);
});

app.MapGet("/api/leads/{id:guid}", async Task<IResult> (Guid id, CancellationToken ct) =>
{
    await using var query = data.CreateCommand(
        "SELECT id,name,email,message,status,owner,version,created_at FROM leads WHERE id = $1");
    query.Parameters.AddWithValue(id);
    await using var reader = await query.ExecuteReaderAsync(ct);
    return await reader.ReadAsync(ct) ? Results.Ok(ReadLead(reader)) : Results.NotFound();
});

app.MapPut("/api/leads/{id:guid}", async Task<IResult> (Guid id, LeadUpdate input, CancellationToken ct) =>
{
    var owner = input.Owner?.Trim() ?? "";
    if (input.Status is not ("new" or "contacted" or "qualified" or "closed") ||
        owner.Length > 80 || input.Version < 1)
        return Results.Problem("Provide a valid status, owner (up to 80 characters), and version.", statusCode: 400);

    await using var query = data.CreateCommand("""
        UPDATE leads SET status = $1, owner = NULLIF($2,''), version = version + 1
        WHERE id = $3 AND version = $4
        RETURNING id,name,email,message,status,owner,version,created_at
        """);
    query.Parameters.AddWithValue(input.Status);
    query.Parameters.AddWithValue(owner);
    query.Parameters.AddWithValue(id);
    query.Parameters.AddWithValue(input.Version);
    await using var reader = await query.ExecuteReaderAsync(ct);
    return await reader.ReadAsync(ct)
        ? Results.Ok(ReadLead(reader))
        : Results.Problem("The lead changed or no longer exists. Refresh and try again.", statusCode: 409);
});

app.Run();

static Lead ReadLead(NpgsqlDataReader reader) => new(
    reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3),
    reader.GetString(4), reader.IsDBNull(5) ? null : reader.GetString(5),
    reader.GetInt32(6), reader.GetDateTime(7));

record NewLead(string? Name, string? Email, string? Message);
record LeadUpdate(string? Status, string? Owner, int Version);
record Lead(Guid Id, string Name, string Email, string Message, string Status, string? Owner,
    int Version, DateTime CreatedAt);
